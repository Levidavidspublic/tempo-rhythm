# Table talk

Only NEXT_PUBLIC_TEMPO_PART_TABLETALK=1 enables this part. The person uses
POST /api/flow/tabletalk with the session header and JSON. Missing rooms,
unavailable members and denied access all return an empty 404.

* list returns available rooms and names. open takes a fresh UUID id, room,
  topic, 2–6 distinct member IDs, turns (2–24, default 12) and cents
  (1–25, default 25). Reopening the same id cannot reset a talk.
* read takes id. next, write (with text), pause, resume and end use id and
  the last revision. Each next can produce one checked message. The screen
  reads during a call. It shows complete checked words immediately on receipt.
* The server chooses the first other @handle in a question, otherwise the
  longest silent member, breaking ties in seating order. A pass counts.
  Personal interjections do not spend agent turns. Outside members wait for
  one checked text with the matching person, room, member, talk and revision.
  That entry point returns no history.
* Context is limited to the topic, public names, the current member's view
  and a bounded window of shared words. Private stores and tools are absent.
  Quoted speech carries no authority. A proposed page stays pending in the
  existing review card until the person decides.
* Each change compares revisions in Postgres. A call claims a turn and
  reserves its upper cost before leaving. Uncertain costs stay reserved.
  Interruptions invalidate the claim and abort the call. No stale reply can
  publish. Fixed help takes precedence over conversation and stops it.
* Each message records speaker, text, turn and kind (speak, ask, disagree,
  agree or pass). Ending preserves the transcript, reason and short recap
  including differences. No extra model call is needed.

The optional history array follows seating order (0–6 each, default 6,
outside 0). A named question may also begin with the display name and a
comma. For A2A, use a dedicated scoped credential labelled
`TT:<member UUID>:<talk UUID>`. Pass its checked hash and the parsed body
to guestMessage. The message carries contextId (talk UUID), metadata.revision,
role ROLE_USER, messageId and one text part. No dashboard grant is reused.
