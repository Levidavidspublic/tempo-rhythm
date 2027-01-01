// Every shared part of the Workspace on one page. For tests and pictures only: no route opens it, and
// nothing in the app imports it. tests/unit/wave-parts.test.tsx draws it. All people here are invented.
// What floats is opened with window.partsFixture.show(name), one at a time, as a person would see it.
import { CalendarDays, Copy, MoreHorizontal, Pencil, Sun, Trash2 } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button as Part } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldDescription, FieldError, Field as FieldPart, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { SheetContent, SheetDescription, SheetHeader, SheetTitle, Sheet as SidePart } from "@/components/ui/sheet";
import { Toaster, toast } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";
import { ProposalCard } from "./ProposalCard";
import { MessageBox } from "./shell/MessageBox";
import { Area, Button, Context, Empty, Field, Links, Loading, Missing, Problem, Select, Sheet, type View } from "./ui";
import { Dock, Rail, TopBar } from "./Zen";

const floating = ["menu", "dialog", "ask", "sheet", "popover", "tooltip", "list", "toast"] as const;
type Floating = (typeof floating)[number];

const cal = calendar("Asia/Jerusalem");
const card = (id: number, status: Proposal["status"], more: Partial<Proposal>): Proposal => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  kind: "task",
  title: "",
  payload: {},
  confidence: 0.9,
  why: null,
  from: { area: "capture", id: null },
  createdAt: 1,
  undoUntil: null,
  status,
  ...more,
});
const waiting = card(1, "pending", {
  title: "Send Maya the invoice",
  payload: { title: "Send Maya the invoice", timeEstimate: 20, energy: "low" },
  why: "You wrote that Maya is waiting for it.",
});
const saved = card(2, "accepted", {
  title: "Water the plants",
  payload: { title: "Water the plants" },
  undoUntil: Date.now() + 300000,
});

function Parts({ show }: { show: (name?: Floating) => void }) {
  const [day, setDay] = useState("today");
  const [planned, plan] = useState("2026-12-28");
  const [done, tick] = useState<Record<string, boolean>>({ plants: true });
  const row = (key: string, title: string, when: string, about?: string) => (
    <Item role="listitem" key={key}>
      <ItemMedia>
        <Checkbox
          aria-label={title}
          checked={!!done[key]}
          onCheckedChange={(on) => tick((all) => ({ ...all, [key]: on === true }))}
        />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
        {about && <ItemDescription>{about}</ItemDescription>}
      </ItemContent>
      <ItemActions>
        <small>{when}</small>
      </ItemActions>
    </Item>
  );
  return (
    <div className="stack" data-parts="">
      <section data-part="buttons">
        <h2>Buttons</h2>
        <div className="line">
          <Button className="primary">Start</Button>
          <Button>Quiet</Button>
          <Button className="link">Link</Button>
          <Button className="quiet-button">Plain</Button>
          <Button className="remove">Remove</Button>
          <Button aria-label="More" className="quiet-button">
            <MoreHorizontal size={19} />
          </Button>
        </div>
        <div className="line">
          <Button aria-pressed>Pressed</Button>
          <Button disabled disabledReason="Write something first.">
            Off
          </Button>
          <Part variant="outline" size="touch">
            Did it
          </Part>
          <Part variant="secondary" size="touch">
            Soft
          </Part>
        </div>
      </section>

      <section data-part="fields">
        <h2>Fields</h2>
        <div className="tiles">
          <Field label="Title" name="title" placeholder="A few words" />
          <FieldPart>
            <FieldTitle>Day</FieldTitle>
            <DatePicker label="Day" name="day" value={planned} onValueChange={plan} />
          </FieldPart>
          <Select label="Energy" name="energy" items={{ low: "Low", high: "High" }} />
          <Field label="Off" name="off" defaultValue="Not now" disabled />
        </div>
        <Area label="What is on your mind?" name="mind" rows={3} />
        <FieldPart data-invalid="true">
          <Label htmlFor="parts-mail">Email</Label>
          <Input id="parts-mail" aria-invalid aria-describedby="parts-mail-error" defaultValue="maya@" />
          <FieldError id="parts-mail-error">Add the part after the @.</FieldError>
        </FieldPart>
        <Field label="How firm may I be?" name="dial" type="range" min={0} max={10} defaultValue={5} />
        <div className="line">
          <Label>
            <Checkbox defaultChecked name="keep" /> Keep the original
          </Label>
          <Label>
            <Checkbox name="other" /> Tell me later
          </Label>
          <Label>
            <Switch defaultChecked name="quiet" /> Quiet hours
          </Label>
          <Label>
            <Switch name="sound" /> Sound
          </Label>
        </div>
        <FieldDescription>Nothing is sent while quiet hours are on.</FieldDescription>
      </section>

      <section data-part="tabs">
        <h2>Tabs</h2>
        <Tabs value={day} onValueChange={setDay}>
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="week">Week</TabsTrigger>
            <TabsTrigger value="progress">Progress</TabsTrigger>
          </TabsList>
          <TabsContent value={day}>One view at a time.</TabsContent>
        </Tabs>
        <Links segmented to={["tasks", "priority", "energy"]} />
      </section>

      <section data-part="list">
        <h2>A list</h2>
        <ItemGroup>
          {row("invoice", "Send Maya the invoice", "20 min, by today", "Open last month’s invoice.")}
          {row("talk", "Write the first page of the talk", "1 hour")}
          {row("plants", "Water the plants", "done at 9:10")}
        </ItemGroup>
      </section>

      <section data-part="group">
        <h2>A group you can pick from</h2>
        <ItemGroup>
          <Item role="listitem" aria-current="true">
            <ItemContent>
              <ItemTitle>Kitchen repaint</ItemTitle>
              <ItemDescription>3 of 8 done</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button>Open</Button>
            </ItemActions>
          </Item>
          <Item role="listitem">
            <ItemContent>
              <ItemTitle>Trip to Lisbon</ItemTitle>
              <ItemDescription>Not started</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button>Open</Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      </section>

      <section data-part="card">
        <h2>A card, a badge and progress</h2>
        <Card>
          <CardHeader>
            <CardTitle>Kitchen repaint</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Progress aria-label="Kitchen repaint" value={3} max={8} />
            <div className="line">
              <Badge variant="secondary">3 of 8 done</Badge>
              <Badge variant="outline">No deadline</Badge>
              <Badge>Now</Badge>
              <Badge variant="destructive">Cannot be undone</Badge>
            </div>
          </CardContent>
        </Card>
      </section>

      <section data-part="floating">
        <h2>What floats</h2>
        <div className="line">
          {floating.map((name) => (
            <Button key={name} onClick={() => show(name)}>
              {name[0].toUpperCase() + name.slice(1)}
            </Button>
          ))}
        </div>
      </section>

      <section data-part="message">
        <h2>Messages</h2>
        <Message align="end">
          <MessageContent>
            <Bubble variant="tinted" align="end">
              <BubbleContent>Can you make the ending kinder?</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message>
          <MessageContent>
            <Bubble variant="ghost">
              <BubbleContent>I added one line after your second idea. It says that one thing is enough.</BubbleContent>
            </Bubble>
            <MessageFooter>Used: this page, and one thing you told me</MessageFooter>
          </MessageContent>
        </Message>
        <MessageBox onSend={() => {}} onAdd={() => {}} />
      </section>

      <section data-part="proposal">
        <h2>Proposal cards</h2>
        <ProposalCard proposal={waiting} area="capture" />
        <ProposalCard proposal={saved} area="capture" />
      </section>

      <section data-part="empty">
        <h2>Empty</h2>
        <Empty action={{ label: "Write a page", onClick: () => {} }}>
          A page can start with one line.
        </Empty>
        <Missing back="notes" />
      </section>
      <section data-part="loading">
        <h2>Loading</h2>
        <Loading retry={() => {}}>Loading your pages…</Loading>
      </section>
      <section data-part="error">
        <h2>Error</h2>
        <Problem action={{ label: "Try again", onClick: () => {} }}>Your pages did not load.</Problem>
        {/* What App shows at the top of a page when a save fails. */}
        <div role="alert" className="alert">
          Couldn’t complete this request. Please retry.
          <Button>Reload</Button>
        </div>
      </section>
    </div>
  );
}

function Floats({ open, close }: { open?: Floating; close: () => void }) {
  const change = (on: boolean) => !on && close();
  return (
    <>
      {open === "menu" && (
        <DropdownMenu open onOpenChange={change}>
          <DropdownMenuTrigger asChild>
            <Button>Page menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>This page</DropdownMenuLabel>
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <Pencil /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Copy /> Make a copy
              </DropdownMenuItem>
              <DropdownMenuItem disabled>
                <CalendarDays /> Put it on a day
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {open === "dialog" && (
        <Sheet label="Task details" close={close}>
          <Field label="Title" name="inside" defaultValue="Send Maya the invoice" />
          <Select label="Priority" name="priority" items={{ high: "High", low: "Low" }} />
          <Button className="primary">Save</Button>
        </Sheet>
      )}
      {open === "ask" && (
        <AlertDialog open onOpenChange={change}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this page?</AlertDialogTitle>
              <AlertDialogDescription>You can bring it back for 30 days.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {open === "sheet" && (
        <SidePart open onOpenChange={change}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Walk</SheetTitle>
              <SheetDescription>20 minutes, any time</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </SidePart>
      )}
      {open === "popover" && (
        <Popover open onOpenChange={change}>
          <PopoverTrigger asChild>
            <Button>Feeling okay</Button>
          </PopoverTrigger>
          <PopoverContent align="start">
            <PopoverHeader>
              <PopoverTitle>How are you feeling?</PopoverTitle>
              <PopoverDescription>I keep the day smaller when it is a hard one.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
      )}
      {open === "tooltip" && (
        <TooltipProvider>
          <Tooltip open>
            <TooltipTrigger asChild>
              <Button aria-label="Night mode">
                <Sun size={19} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Night mode</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </>
  );
}

function Page() {
  const [open, setOpen] = useState<Floating>();
  const [theme, setTheme] = useState("light");
  const [still, setStill] = useState(false);
  const show = (name?: Floating) => {
    setOpen(name);
    if (name === "toast")
      toast("Saved to Tuesday", { duration: Number.POSITIVE_INFINITY, action: { label: "Undo", onClick: () => {} } });
    else toast.dismiss();
    if (name === "list") {
      const energy = document.querySelector<HTMLElement>("[data-part=fields] [data-name=energy]");
      energy?.focus();
      energy?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    }
  };
  Object.assign(window, { partsFixture: { show, setTheme, setStill } });
  const go = () => {};
  // Only what the parts read. A screen gets the whole view from App.
  const view = { screen: "tasks", mock: true, cal, go, run: async (write: () => Promise<unknown>) => void (await write()) };
  return (
    <div
      className="tf"
      data-tempo-flow=""
      data-screen="tasks"
      data-zen-theme={theme}
      data-still={still}
      lang="en"
      dir="ltr"
    >
      <Rail screen="tasks" go={go} counts={{ needsYou: 1 }} />
      <ResizablePanelGroup className="workspace-panes" disabled>
      <ResizablePanel id="workspace-page">
      <main>
        <TopBar name="Dana Example" intro={false} waiting={false} mock go={go} exit={go} find={go} more={go} />
        <div className="content" id="flow-content" tabIndex={-1}>
          <div className="page-head">
            <h1 className="display">Shared parts</h1>
          </div>
          <Context.Provider value={view as unknown as View}>
            <fieldset>
              <div className="line">
                <Floats open={open} close={() => show()} />
              </div>
              <Parts show={show} />
            </fieldset>
          </Context.Provider>
        </div>
        <Toaster position="bottom-center" />
      </main>
      </ResizablePanel>
      </ResizablePanelGroup>
      <Dock screen="tasks" go={go} />
    </div>
  );
}

declare global {
  interface Window {
    partsFixture: { show: (name?: Floating) => void; setTheme: (theme: string) => void; setStill: (still: boolean) => void };
  }
}
createRoot(document.body.appendChild(document.createElement("div"))).render(<Page />);
