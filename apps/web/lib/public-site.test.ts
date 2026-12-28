import { spawnSync } from "bun";
import { describe, expect, test } from "bun:test";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import { BETA_SITE_GET_PATHS } from "./rootEntry";

describe("the public site", () => {
  const pages = ["/", "/features", "/about", "/about/amit", "/contact", "/download"] as const;
  test("search engines see only the six exact pages", () => {
    expect(sitemap()).toEqual(pages.map(path => ({ url: "https://tempoflow.dev" + path })));
    expect(robots().rules).toEqual({ userAgent: "*", allow: pages.map(path => path + "$"), disallow: "/" });
    expect(BETA_SITE_GET_PATHS).toEqual([...pages, "/coming-soon", "/sitemap.xml", "/robots.txt", "/tempo-share.png", "/tempo-today.webp", "/tempo-tasks.webp"]);
  });
});

describe("public contact setting", () => {
  test("a release fails clearly without a usable address", () => {
    for (const address of ["", "invalid", "founder@example.invalid"]) {
      const result = spawnSync([process.execPath, "-e", 'import "./next.config.ts"'], {
        cwd: `${import.meta.dir}/..`,
        env: {
          ...process.env,
          NODE_ENV: "production",
          GITHUB_REF_NAME: "release",
          NEXT_PUBLIC_CONTACT_EMAIL: address,
        },
      });
      if (address === "founder@example.invalid") {
        expect(result.exitCode).toBe(0);
      } else {
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr.toString()).toContain("NEXT_PUBLIC_CONTACT_EMAIL is missing or invalid");
      }
    }
  });
});
