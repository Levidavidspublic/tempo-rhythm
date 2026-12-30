// From the repo root, set PHONE_EXPORT, PHONE_PICTURES, TEMPO_WALK_AREAS=phone and one TEMPO_WALK_WIDTHS per fresh fixture.
export {};
// Supplemental area for the local fixture only. The standard walk runs separately.
Bun.plugin({name: "expo-area", setup(build) {
  build.onLoad({filter: /\/scripts\/tempo-walk\.ts$/}, async ({path}) => {
    const source = await Bun.file(path).text();
    return {loader:"ts", contents:source
      .replace("const wanted =", 'walkAreas.push("phone"); const wanted =')
      .replace('await import(`./walk/${area}.ts`)', `area === "phone" ?
        {steps:[{name:"capture and coach with approved accounts",run:async area => {
          const {walkCoach} = await import("../apps/phone/walk-coach");
          await walkCoach(area, server.users.get("pending").email, email => server.inbox.get(email));
        }}]} : await import(\`./walk/\${area}.ts\`)`)};
  });
}});
await import(process.cwd() + "/scripts/tempo-walk.ts");
