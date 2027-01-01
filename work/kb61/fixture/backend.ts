
const rows=[{_id:"habit-one",name:"Walk outside",cadence:"daily",createdAt:1,currentStreak:0,longestStreak:0}];
const state={calls:[],held:[],closes:0,throwNext:false};
window.__kb61={state,settle(ok){const task=state.held.shift();if(!task)throw Error("No pending save");
  if(ok)task.resolve("new-habit");else task.reject(Error("RAW_BACKEND_DETAIL"));}};
export function useConvexAuth(){return {isAuthenticated:true,isLoading:false}}
export function useQuery(ref,args){if(args==="skip")return undefined;
 if(ref==="users.getProfile")return {_id:"fictional-user"};if(ref==="habits.list")return rows;return [];}
export function useMutation(ref){return args=>{state.calls.push({ref,args});
 if(state.throwNext){state.throwNext=false;throw Error("RAW_BACKEND_DETAIL")}
 if(ref==="habits.create")return new Promise((resolve,reject)=>state.held.push({resolve,reject}));
 return Promise.resolve({currentStreak:0});}}
