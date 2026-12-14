import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { landingPath, requiredPermission } from "../src/routes/staffPermissions.js";

// Import the actual service with a test API URL; no browser/test dependencies needed.
async function setup(handler, saved = null) {
  const storage = new Map(saved ? [["medios_staff_session_v1", JSON.stringify(saved)]] : []);
  globalThis.sessionStorage = { getItem: key => storage.get(key) ?? null, setItem: (key,value) => storage.set(key,value), removeItem: key => storage.delete(key) };
  globalThis.fetch = async (url, options) => {
    const result = await handler(new URL(url).pathname, options);
    return new Response(JSON.stringify(result.body), { status: result.status || 200 });
  };
  const api = (await readFile(new URL("../src/services/apiService.js", import.meta.url), "utf8"))
    .replaceAll("import.meta.env", '({ VITE_API_BASE_URL: "https://api.test" })');
  const apiUrl = `data:text/javascript;base64,${Buffer.from(api).toString("base64")}`;
  const auth = (await readFile(new URL("../src/services/authService.js", import.meta.url), "utf8"))
    .replace('"./apiService.js"', JSON.stringify(apiUrl));
  const module = await import(`data:text/javascript;base64,${Buffer.from(auth).toString("base64")}#${crypto.randomUUID()}`);
  return { ...module, storage };
}
const user = { id: "staff1", role: { name: "DOCTOR" }, permissions: ["patients:read"] };
const credentials = { hospitalCode: "DEMO", email: "doctor@example.com", password: "example-password" };
const issued = { accessToken: "access1", refreshToken: "refresh-token-one", expiresIn: 900 };

test("real login sends hospital identity and loads permissions without storing a password/access token", async () => {
  const { authService, storage } = await setup((path, options) => {
    if (path === "/auth/login") { assert.deepEqual(JSON.parse(options.body), credentials); return {body: issued}; }
    assert.equal(path, "/users/me"); assert.equal(options.headers.Authorization, "Bearer access1"); return {body:user};
  });
  assert.equal((await authService.login(credentials)).role, "DOCTOR");
  assert.deepEqual(JSON.parse(storage.values().next().value), {refreshToken: issued.refreshToken});
});
test("failed login never grants a local session", async () => {
  const { authService, storage } = await setup(() => ({status:401,body:{message:"Invalid email or password"}}));
  await assert.rejects(authService.login(credentials), /Invalid email or password/);
  assert.equal(storage.size,0); assert.equal(await authService.restore(),null);
});
test("concurrent restore and API requests share one refresh token rotation", async () => {
  let rotations=0;
  const { authService, authenticatedRequest, storage } = await setup(async path => {
    if (path === "/auth/refresh") { rotations++; await new Promise(resolve=>setTimeout(resolve,10)); return {body:{...issued,refreshToken:"rotated-refresh-token"}}; }
    return {body:user};
  }, {refreshToken:"initial-refresh-token"});
  await Promise.all([authService.restore(),authService.restore(),authenticatedRequest("/users/me")]);
  assert.equal(rotations,1);
  assert.equal(JSON.parse(storage.values().next().value).refreshToken,"rotated-refresh-token");
});
test("expired/revoked refresh session is cleared instead of falling back to mock login", async () => {
  const {authService,storage}=await setup(()=>({status:401,body:{message:"Invalid refresh token"}}),{refreshToken:"expired-refresh-token"});
  await assert.rejects(authService.restore(),/Invalid refresh token/); assert.equal(storage.size,0);
});
test("403 does not trigger refresh or destroy an otherwise valid session", async () => {
  let refreshes=0;
  const {authService,authenticatedRequest,storage}=await setup(path=>{
    if(path==="/auth/login")return {body:issued};
    if(path==="/users/me")return {body:user};
    if(path==="/auth/refresh")refreshes++;
    return {status:403,body:{message:"Insufficient permissions"}};
  });
  await authService.login(credentials); await assert.rejects(authenticatedRequest("/billing"),/Insufficient permissions/);
  assert.equal(refreshes,0);assert.equal(storage.size,1);
});
test("logout sends tokens for server revocation and clears browser state even on network failure", async () => {
  let revoked=false;
  const {authService,storage}=await setup((path,options)=>{
    if(path==="/auth/login")return {body:issued};
    if(path==="/users/me")return {body:user};
    assert.equal(path,"/auth/logout"); assert.equal(JSON.parse(options.body).refreshToken,issued.refreshToken); revoked=true; throw new Error("offline");
  });
  await authService.login(credentials); await assert.rejects(authService.logout(),/could not confirm/);
  assert.equal(revoked,true);assert.equal(storage.size,0);
});
test("route permissions use backend names and unsupported routes fail closed",()=>{
  assert.equal(requiredPermission("/staff/patients/new"),"patients:create");
  assert.equal(requiredPermission("/staff/patients/123"),"patients:read");
  assert.equal(requiredPermission("/staff/whatsapp"),undefined);
  assert.equal(landingPath(user),"/staff/patients");
});
