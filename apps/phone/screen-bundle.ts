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
 const matrix=scenario==="rows"||scenario==="partial";
 if(matrix){
   window.writes=[];
   const rows=window.cachedTasks;
   for(const t of rows)await client.create(account.user.id,"tasks",{id:t.id,title:t.title,status:"todo",priority:"medium"});
   const update=client.update.bind(client);
   client.update=async(uid,table,id,patch)=>{
     const first=!window.writes.length;
     window.writes.push(id);
     if(first)await new Promise(resolve=>window.completeTick=resolve);
     if(window.failNext){window.failNext=false;throw Error("Offline")}
     if(first&&window.outcome==="failed")throw Error("Offline");
     const result=await update(uid,table,id,patch);
     rows.find(t=>t.id===id).done=patch.status==="done";
     if(first&&window.outcome==="uncertain")throw Error("No reply");
     return result;
   };
 }
 const today=async()=>matrix?window.cachedTasks.slice():scenario==="cached"&&window.cachedTasks?window.cachedTasks:scenario==="tasks"||scenario==="cached"?[{id:taskId,title:"Water fern",done:false}]:[];
 const session=createSession({resume:async()=>true,today,flow,
  tick:async (id,done)=>{if(matrix)return client.update(account.user.id,"tasks",id,{status:done?"done":"todo"}); window.cachedTasks=window.cachedTasks.filter(row=>row.id!==id)}
 });
 window.syncTasks=()=>session.refresh();
 await session.resume();
 function Screen(){
  const state=useSyncExternalStore(session.subscribe,session.state);
  window.snapshot=state;
  return <Day safeTop={window.safeTop} initialTasks={state.tasks} session={session} current={current}
   alarms={{supported:false,list:async()=>[]}} renew={fn=>scenario==="cached"||scenario==="partial"?Promise.reject(new Error("Offline")):fn()} today={today}
   storage={{read:()=>window.unsent?{writing:{pending:{words:window.unsent,id:taskId,kind:"notes",page:"Notes"}}}:{},patch:()=>{}}} flow={flow}/>;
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
						contents: process.argv[3] === "opening" ? openingFixture : fixture,
					}));
					// Keep Chromium layout, but route Day through its native scroll logic.
					if (
						process.argv[3]?.startsWith("offline-") &&
						["android", "ios"].includes(process.argv[2])
					) {
						build.onResolve({ filter: /^react-native$/ }, ({ importer }) =>
							importer.endsWith("/phoneapp/Day.tsx")
								? { path: "day", namespace: "native-day" }
								: undefined,
						);
						build.onLoad({ filter: /.*/, namespace: "native-day" }, () => ({
							loader: "js",
							contents: `
 import {Platform as host} from "react-native";
 export {Text,View,ScrollView} from "react-native";
 export const AppState={currentState:"active",addEventListener(_,fn){
  window.lifecycle=state=>{AppState.currentState=state;fn(state)};
  return {remove(){delete window.lifecycle}};
 }};
 export const Platform={...host,OS:${JSON.stringify(process.argv[2])}};
 export const AccessibilityInfo={announceForAccessibility:words=>{window.announced=words;window.announcements?.push(words)}};
 window.dayPlatform=Platform.OS;
 `,
						}));
					}
					if (process.argv[3] === "opening") {
						build.onResolve({ filter: /^react-native$/ }, ({ importer }) =>
							importer.endsWith("/HelpScroll.tsx")
								? { path: "host", namespace: "native-test" }
								: undefined,
						);
						build.onLoad({ filter: /.*/, namespace: "native-test" }, () => ({
							contents: nativeHost,
							loader: "js",
						}));
					}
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

// Exercise the real HelpScroll component and React layout effects. Only
// the native host and its layout events are supplied by this fixture.
const openingFixture = `
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { HelpScroll } from "./HelpScroll";
const root=createRoot(document.getElementById("root"));
window.start=(urgent)=>{
 const positions=[];
 window.positions=positions;
 const signs=[];
 flushSync(()=>root.render(<HelpScroll key={String(urgent)} room={208}
  help={{urgent,medicine:!urgent,line:urgent?"Emergency":"Medicine"}}
  indicate={s=>signs.push(s)}/>));
 flushSync(()=>{
  window.host.onLayout({nativeEvent:{layout:{width:320,height:152}}});
  window.host.onContentSizeChange(320,405);
 });
 const anchor=window.host.children.props.anchor;
 flushSync(()=>{
  if(urgent){
   anchor.group(141);
   anchor.panel({y:35,height:86});
  }else{
   anchor.text({nativeEvent:{lines:[
    {text:"First line",y:0,height:29},
    {text:"בישראל 101.",y:174,height:29},
    {text:"Last line",y:203,height:29}
   ]}});
  }
 });
 const first=positions.length;
 flushSync(()=>window.host.onLayout({nativeEvent:{layout:{width:320,height:209}}}));
 return {first,positions,signs};
};
`;
const nativeHost = `
import {useImperativeHandle} from "react";
export const Platform={OS:${JSON.stringify(process.argv[2])}};
export function ScrollView({ref,...props}){
 window.host=props;
 useImperativeHandle(ref,()=>({scrollTo:options=>window.positions.push(options)}),[]);
 return null;
}
`;

if (import.meta.main)
	await Bun.write(Bun.stdout, await bundle(process.argv[2] === "browser"));
