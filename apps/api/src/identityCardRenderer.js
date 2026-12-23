import {vercelRuntime,deferredWorkload} from './serverlessRuntime.js';

export const titles = {
  SUB_ADMIN: "SUB-ADMIN", AGENT: "AGENT", SUB_AGENT: "SUB-AGENT",
  EMPLOYEE: "EMPLOYEE", MEMBER: "MEMBERSHIP"
};
export const rendererRevision = 5;

export async function renderIdentityCard(...args) {
 if(vercelRuntime)throw deferredWorkload('Browser/PDF rendering');
 const renderer=await import('./identityCardRenderer.browser.js');
 return renderer.renderIdentityCard(...args);
}
