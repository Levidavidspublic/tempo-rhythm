import { expect, test } from "bun:test";
import { checked, move, revise, type Dashboard } from "../../apps/web/lib/dashboards/definition";

const first = { kind:"number", source:"open", settings:{limit:5} } as const;
const board: Dashboard = { name:"Morning", purpose:"Choose a place to start.", layout:"stack",
  blocks:[first,{kind:"note",source:"notes",settings:{limit:1}}] };
test("strict data only", () => {
  expect(checked(board)).toEqual(board);
  for (const bad of [{kind:"html"},{source:"url"},{source:"notes"},{settings:{limit:50}},
    {settings:{limit:2,html:"script"}},{script:"alert(1)"}])
    expect(checked({...board,blocks:[{...first,...bad}]})).toBeNull();
  for (const name of ["<script>run()</script>", "javascript:alert(1)", " ", "x".repeat(9000)])
    expect(checked({...board,name})).toBeNull();
  expect(checked({...board,blocks:Array(13).fill(first)})).toBeNull();
  expect(checked({...board,owner:"other"})).toBeNull();
});
test("moving and undo preserve the original order and name", () => {
  const start = {current:board,past:[]};
  const moved = revise(start,{...board,blocks:move(board.blocks,0,1)});
  expect(moved.current.blocks[1]).toEqual(first);
  expect(revise(revise(revise(moved,{...board,name:"Changed"})))).toEqual(start);
});
