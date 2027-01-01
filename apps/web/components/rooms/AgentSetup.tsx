"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useEffect, useState } from "react";
import { roomsApi } from "./api";
import { handleFromPath } from "./mention";
import { Area, Button, Field, Loading } from "@/components/flow/ui";
import { reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { AgentSetup, RoomApp } from "@/lib/rooms/apps";

type Settings = { agent: AgentSetup; apps: RoomApp[]; rooms: { id: string; title: string }[] };

export function AgentEditor({
  roomId,
  handle,
  onClose,
}: {
  roomId: string;
  handle: string;
  onClose: (saved: boolean) => void;
}) {
  const [data, setData] = useState<Settings>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    const target = { roomId, handle };
    Promise.all([
      callFlow<Pick<Settings, "agent">>("rooms", "agent", target),
      callFlow<Pick<Settings, "apps">>("rooms", "apps"),
      callFlow<Pick<Settings, "rooms">>("rooms", "agent_rooms", target),
    ])
      .then(([setup, list, places]) => {
        if (current) setData({ ...setup, ...list, ...places });
      })
      .catch(() => {
        if (current) setError("Settings could not load. Close and try again.");
      });
    return () => {
      current = false;
    };
  }, [roomId, handle]);
  const edit = (patch: Partial<AgentSetup>) => {
    if (data) setData({ ...data, agent: { ...data.agent, ...patch } });
  };
  const save = async () => {
    if (!data || saving) return;
    setSaving(true);
    setError("");
    const { role, instructions, apps, version } = data.agent;
    try {
      await callFlow("rooms", "agent_save", {
        roomId,
        handle,
        version,
        role,
        instructions,
        apps: apps.filter((x) => data.apps.some((a) => a.path === x.path)),
      });
      onClose(true);
    } catch (e) {
      setError(
        reason(e) === "stale"
          ? "These settings changed. Close and reopen them to check."
          : "Settings could not save. Check the apps and try again."
      );
      setSaving(false);
    }
  };
  return (
    <form
      className="room-editor"
      aria-label={`Settings for @${handle}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {data ? (
        <>
          <h3>{data.agent.name} in this room</h3>
          <Field
            label="Role"
            disabled={saving}
            maxLength={200}
            value={data.agent.role}
            placeholder="For example, editor"
            onChange={(e) => edit({ role: e.target.value })}
          />
          <Area
            label="Instructions"
            disabled={saving}
            rows={3}
            maxLength={4000}
            value={data.agent.instructions}
            onChange={(e) => edit({ instructions: e.target.value })}
          />
          <fieldset>
            <legend>Allowed apps</legend>
            <p>Each write waits for your yes.</p>
            {!data.apps.length && <p>Not on yet. No apps are set up.</p>}
            {data.apps.map(({ path, name, canRead, canWrite }) => {
              const grant = data.agent.apps.find((x) => x.path === path);
              const change = (read: boolean, write: boolean) =>
                edit({
                  apps: [
                    ...data.agent.apps.filter((x) => x.path !== path),
                    ...(read ? [{ path, read, write }] : []),
                  ],
                });
              return (
                <div key={path} className="line">
                  <strong>{name}</strong>
                  <Label>
                    <Checkbox
                      aria-label={`Read ${name}`}
                      checked={!!grant?.read}
                      disabled={saving || !canRead}
                      onCheckedChange={(on) => change(on === true, false)}
                    />
                    Read
                  </Label>
                  {canWrite ? (
                    <Label>
                      <Checkbox
                        aria-label={`Write ${name}`}
                        disabled={saving || !grant?.read}
                        checked={!!grant?.write}
                        onCheckedChange={(on) => change(true, on === true)}
                      />
                      Write
                    </Label>
                  ) : (
                    <span>Read only</span>
                  )}
                </div>
              );
            })}
          </fieldset>
          <p>
            Rooms with this connection · {data.rooms.map((r) => r.title).join(", ")}. Each
            conversation stays separate.
          </p>
        </>
      ) : (
        !error && <Loading rows={2}>Loading settings…</Loading>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="line">
        {data && (
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save agent"}
          </Button>
        )}
        <Button disabled={saving} onClick={() => onClose(false)}>
          Close
        </Button>
      </div>
    </form>
  );
}

export function AddAgent({
  roomId,
  handles,
  onAdded,
}: {
  roomId: string;
  handles: string[];
  onAdded: (handle: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const handle = handleFromPath(name, new Set(handles));
  async function add() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(false);
    try {
      const out = await roomsApi({
        op: "add_agent",
        room: roomId,
        handle,
        display_name: name.trim(),
        kind: "builtin",
      });
      if (!out.agent) throw Error("unavailable");
      setName("");
      setOpen(false);
      onAdded(handle);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }
  if (!open)
    return (
      <Button className="text" onClick={() => setOpen(true)}>
        Add agent
      </Button>
    );
  return (
    <form
      className="room-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <Field
        label="Agent name"
        disabled={saving}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        maxLength={80}
      />
      {name.trim() && <p>Use @{handle} to ask this agent. You can set its role and apps next.</p>}
      {error && <p role="alert">This agent could not join. Try a different name.</p>}
      <div className="line">
        <Button type="submit" disabled={!name.trim() || saving}>
          Add to room
        </Button>
        <Button disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
