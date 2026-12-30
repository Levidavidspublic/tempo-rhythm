import { checkSource } from "./audit";
import { names, parts, report } from "./catalog";
import { proofs, record } from "./proofs";

async function main(args: string[]) {
  const errors = checkSource();
  if (errors.length) {
    console.error("Update the switchboard table", ...errors);
    return 1;
  }
  const directory = process.env.TEMPO_SWITCHBOARD_PROOFS;
  if (args.length === 3 && args[0] === "--record" && directory) {
    await record(directory, args[1], args[2]);
  } else if (args.length === 1 && args[0] === "--names") {
    process.stdout.write(names(parts));
    return 0;
  } else if (args.length) {
    console.error("Use --names or configure TEMPO_SWITCHBOARD_PROOFS and use --record SWITCH pass|fail");
    return 1;
  }
  for (const row of report(process.env, await proofs(directory))) {
    console.log(row.name, row.on ? "ON" : "OFF", row.flag, row.contract ?? "Contract ID unknown");
    for (const check of row.checks) console.log(" ", check.name, check.set ? "SET" : "UNSET", check.optional ? "(optional)" : "");
    console.log("  Paid service", row.paid ? "yes" : "no");
    console.log("  Last site check", row.last);
    console.log("  Kit", row.kitProof);
    console.log("  Try", row.step);
  }
  return 0;
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(() => {
  console.error("Cannot check sources or save proof. Check the checkout, switch name and proof directory.");
  process.exitCode = 1;
});
