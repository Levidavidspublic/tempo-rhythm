import { spawnSync } from "bun";
import { describe, expect, test } from "bun:test";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import { inBeta } from "./beta-setting.fixture";
import { BETA_SITE_GET_PATHS } from "./rootEntry";

describe("the public site", () => {
  const pages = ["/", "/features", "/about", "/about/amit", "/contact", "/download"] as const;
  test("search engines see only the six exact pages", () => inBeta("open", () => {
    expect(sitemap()).toEqual(pages.map(path => ({ url: "https://tempoflow.dev" + path })));
    expect(robots().rules).toEqual({ userAgent: "*", allow: pages.map(path => path + "$"), disallow: "/" });
    expect(BETA_SITE_GET_PATHS).toEqual([...pages, "/helpers", "/changelog", "/coming-soon", "/sitemap.xml", "/robots.txt", "/tempo-share.png", "/tempo-today.webp", "/tempo-tasks.webp"]);
  }));
});

test("a beta with closed pages names none of them to search engines", () => {
  const names = ["TEMPO_SURFACE", "TEMPO_BETA_OPEN_PAGES"] as const;
  const before = names.map((name) => [name, process.env[name]] as const);
  try {
    process.env.TEMPO_SURFACE = "invite-beta";
    for (const value of [undefined, "", "0", "true", " 1", "1 ", "11"]) {
      if (value === undefined) delete process.env.TEMPO_BETA_OPEN_PAGES;
      else process.env.TEMPO_BETA_OPEN_PAGES = value;
      expect(robots()).toEqual({
        rules: { userAgent: "*", allow: ["/$", "/about$", "/about/amit$", "/contact$"], disallow: "/" },
      });
    }
    process.env.TEMPO_BETA_OPEN_PAGES = "1";
    expect(robots()).toMatchObject({ sitemap: "https://tempoflow.dev/sitemap.xml" });
    expect(JSON.stringify(robots())).toContain("/features$");
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

describe("public contact setting", () => {
  test("a release fails clearly without a usable address", () => {
    for (const address of ["", "amitlevin@amitlevin.tech"]) {
      // The address is a constant in lib/contact.ts. This build gets another one in its place.
      const result = spawnSync([process.execPath, "-e", `
        import { plugin } from "bun";
        plugin({ name: "address", setup(build) {
          build.onLoad({ filter: /lib[\\/]contact\\.ts$/ }, () => ({
            contents: "export const CONTACT_EMAIL = " + ${JSON.stringify(JSON.stringify(address))}, loader: "ts",
          }));
        } });
        await import("./next.config.ts");
      `], {
        cwd: `${import.meta.dir}/..`,
        env: { ...process.env, NODE_ENV: "production", GITHUB_REF_NAME: "release" },
      });
      if (address) {
        expect(result.exitCode).toBe(0);
      } else {
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr.toString()).toContain("NEXT_PUBLIC_CONTACT_EMAIL is missing or invalid");
      }
    }
  });

  test("an old build setting does not change or remove the address", () => {
    for (const setting of ["", "invalid", "founder@example.invalid"]) {
      const result = spawnSync([process.execPath, "-e", `
        await import("./next.config.ts");
        process.stdout.write((await import("./lib/contact")).CONTACT_EMAIL);
      `], {
        cwd: `${import.meta.dir}/..`,
        env: { ...process.env, NODE_ENV: "production", GITHUB_REF_NAME: "release", NEXT_PUBLIC_CONTACT_EMAIL: setting },
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout.toString()).toBe("amitlevin@amitlevin.tech");
    }
  });
});

test("downloads only link to configured HTTPS files or a TestFlight invitation", () => {
  const links = {
    NEXT_PUBLIC_ANDROID_APK_URL: "https://files.example.invalid/tempo.apk",
    NEXT_PUBLIC_TESTFLIGHT_URL: "https://testflight.apple.com/join/example",
    NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL: "https://files.example.invalid/tempo.exe",
    NEXT_PUBLIC_MAC_DOWNLOAD_URL: "https://files.example.invalid/tempo.dmg",
    NEXT_PUBLIC_LINUX_DOWNLOAD_URL: "https://files.example.invalid/tempo.deb",
  };
  for (const setting of ["", "http://example.invalid/unsafe", "configured"]) {
    const result = spawnSync([process.execPath, "-e", `
      import {createElement as h} from "react";
      import {renderToStaticMarkup} from "react-dom/server";
      import {LocaleProvider} from "./components/providers/LocaleProvider";
      import {ThemeProvider} from "./components/providers/ThemeProvider";
      import Page from "./app/download/page";
      process.stdout.write(renderToStaticMarkup(h(ThemeProvider, null, h(LocaleProvider, null, h(Page)))));
    `], {
      cwd: `${import.meta.dir}/..`,
      env: {
        ...process.env,
        ...setting === "configured" ? links : Object.fromEntries(Object.keys(links).map(key => [key, setting])),
      },
    });
    expect(result.exitCode).toBe(0);
    const html = result.stdout.toString().split("<dl>")[1]?.split("</dl>")[0] ?? "";
    expect(html).toContain("TestFlight by invitation for now");
    if (setting === "configured") {
      for (const href of Object.values(links)) expect(html).toContain(`href="${href}"`);
    } else {
      expect(html).not.toContain("href=");
      expect(html.match(/In testing/g)).toHaveLength(4);
    }
  }
});
