import { resolve } from "node:path";
// Exercise Day's real navigation, scroll container, Compose and session.
// Chromium supplies layout via RN Web for both native and browser component trees.
// Only the device bridge and the network peer are replaced.
const fixture = `
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {Dimensions,Keyboard,Linking} from "react-native";
const listeners=new Map();
Keyboard.addListener=(event,fn)=>{listeners.set(event,fn);return {remove:()=>listeners.delete(event)}};
// The simulated keyboard and system font change together in the same frame.
window.raise=(y,h,scale=1)=>flushSync(()=>{Dimensions.get("window").fontScale=scale;listeners.get("keyboardDidShow")?.({endCoordinates:{screenY:y,height:h}})});
Linking.openURL=async url=>{window.dial=url};
import {useSyncExternalStore} from "react";
import {createFlow} from "../../packages/core";
import {practice} from "../web/lib/insforge/flow/practice";
import {createSession} from "./session";
import {Day} from "./parts/phoneapp/Day";
import {Help as WebHelp} from "../web/components/coach-crisis/Help";
window.renderWebHelp=()=>{
const reference=document.body.appendChild(document.createElement("aside"));
reference.hidden=true;
reference.style.fontSize="19px";
createRoot(reference).render(<WebHelp/>);
};
const root=createRoot(document.getElementById("root"));
window.start=async (scenario)=>{
 const {client,account}=practice();
 account.profile.onboardedAt=1;
 const current=()=>({client,account,status:"approved"});
 const flow=createFlow(async(path,init)=>{
  window.called=true;
  if(scenario==="slow") await new Promise(done=>window.release=done);
  return fetch("/reply",init);
 },"UTC");
 const taskId=crypto.randomUUID(); if(scenario==="tasks")await client.create(account.user.id,"tasks",{id:taskId,title:"Water fern",description:"By the window",priority:"medium",status:"todo"});
 const today=async()=>scenario==="tasks"||scenario==="cached"?[{id:taskId,title:"Water fern",done:false}]:[];
 const session=createSession({resume:async()=>true,today,flow});
 await session.resume();
 function Screen(){
  const state=useSyncExternalStore(session.subscribe,session.state);
  window.snapshot=state;
  return <Day safeTop={window.safeTop} initialTasks={state.tasks} session={session} current={current}
   alarms={{supported:false,list:async()=>[]}} renew={fn=>scenario==="cached"?Promise.reject(new Error("Offline")):fn()} today={today}
   storage={{read:()=>({}),patch:()=>{}}} flow={flow}/>;
 }
 window.called=false;
 root.render(<Screen/>);
};
`;
async function bundle(browser: boolean) {
	const result = await Bun.build({
		entrypoints: [resolve(import.meta.dir, "index.ts")],
		target: "browser",
		define: { "process.env.NODE_ENV": '"production"', __DEV__: "false" },
		plugins: [
			{
				name: "phone-screen",
				setup(build) {
					build.onLoad({ filter: /phone\/index\.ts$/ }, () => ({
						loader: "tsx",
						contents: fixture,
					}));
					build.onResolve({ filter: /^react-native$/ }, () => ({
						path: require.resolve("react-native-web"),
					}));
					build.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, ({ path }) => ({
						path: require.resolve(path),
					}));
					build.onResolve({ filter: /^@\// }, ({ path }) => ({
						path: require.resolve("../web/" + path.slice(2)),
					}));
					build.onLoad({ filter: /\.css$/ }, () => ({
						loader: "js",
						contents: "",
					}));
					build.onLoad({ filter: /phoneapp\/device\.ts$/ }, () => ({
						loader: "js",
						contents:
							"export const uuid=()=>crypto.randomUUID(),listen=undefined,watchKeyboard=fn=>{window.inset=fn;return ()=>{delete window.inset}};",
					}));
					if (browser)
						build.onResolve(
							{ filter: /\/(controls|Medicine|Help)$/ },
							({ path, importer }) => {
								const web = resolve(importer, "..", path + ".web.tsx");
								if (Bun.file(web).size) return { path: web };
							},
						);
				},
			},
		],
	});
	if (!result.success)
		throw Error(result.logs.map((log) => log.message).join("\n"));
	return result.outputs[0].text();
}

if (import.meta.main)
	await Bun.write(Bun.stdout, await bundle(process.argv[2] === "browser"));
