import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "pick, move, reload and open in a separate browser context",
    async run({page,flow,api,user,other,rows,signedInTab,beta}) {
      await flow("my-dashboard");
      const picker = page.locator(".content").getByRole("combobox",{name:"Layout"});
      await picker.click();
      await page.getByRole("option",{name:"Student",exact:true}).click();
      const up=page.getByRole("button",{name:"Move Planned today up",exact:true});
      await up.press("Enter");
      await expect(page.getByText("Saved to your account.",{exact:true})).toBeVisible();
      const first=page.locator(".content h2").first();
      await expect(first).toHaveText("Planned today");
      await page.reload();
      await expect(picker).toHaveText("Student");
      await expect(first).toHaveText("Planned today");
      const second=await signedInTab();
      try {
        await second.goto(beta+"/my-dashboard");
        await expect(second.locator(".content").getByRole("combobox",{name:"Layout"})).toHaveText("Student");
        await expect(second.locator(".content h2").first()).toHaveText("Planned today");
      } finally { await second.context().close(); }
      const result=await api("dash","read");
      expect(result.data.orders.student).toEqual(["today","study","time"]);
      expect((await api("dash","save",{version:0,preset:"agents",orders:{}})).status).toBe(409);
      expect((await api("dash","read",{user_id:other.id})).status).toBe(400);
      expect((await api("dash","save",{version:result.data.version,preset:"student",orders:{student:["code"]}})).status).toBe(400);
      const [own]=await rows`select preset from public.dash_layouts where user_id=${user.id}`;
      expect(own.preset).toBe("student");
      const [outside]=await rows`select public.flow_dash(${other.id},'read','{}') as data`;
      expect(outside.data.orders).not.toEqual(result.data.orders);
    }
  },
  {
    name:"approved owners only, no browser SQL grants, undo restores the prior schema",
    async run({rows,user,other}) {
      const undo=await Bun.file("insforge/undo/dash_layouts.sql").text();
      await rows.begin(async tx=>{
        await tx`savepoint dash_check`;
        await tx`update public.account_gate set is_active=false where user_id=${other.id}`;
        const [denied]=await tx`select public.flow_dash(${other.id},'read','{}') as data`;
        expect(denied.data.error).toBe("approval");
        const [rights]=await tx`select has_table_privilege('authenticated','public.dash_layouts','select') as direct,
          has_function_privilege('authenticated','public.flow_dash(uuid,text,jsonb)','execute') as rpc`;
        expect(rights).toEqual({direct:false,rpc:false});
        await tx.unsafe(undo).simple();
        const [gone]=await tx`select to_regclass('public.dash_layouts') as tab, to_regprocedure('public.flow_dash(uuid,text,jsonb)') as fn`;
        expect(gone).toEqual({tab:null,fn:null});
        await tx`rollback to savepoint dash_check`;
        const [restored]=await tx`select public.flow_dash(${user.id},'read','{}') as data`;
        expect(restored.data.preset).toBe("student");
      });
    }
  }
];
