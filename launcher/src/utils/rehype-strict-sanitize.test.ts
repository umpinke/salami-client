import { test } from "node:test";
import assert from "node:assert/strict";
import { rehypeStrictSanitize } from "./rehype-strict-sanitize.ts";

type Node = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[] };

const el = (tagName: string, properties: Record<string, unknown> = {}, children: Node[] = []): Node => ({
  type: "element",
  tagName,
  properties,
  children,
});
const text = (value: string): Node => ({ type: "text", value });

function run(children: Node[]): Node {
  const tree: Node = { type: "root", children };
  rehypeStrictSanitize()(tree as never);
  return tree;
}

function tags(node: Node): string[] {
  return (node.children ?? []).flatMap((c) => (c.type === "element" ? [c.tagName!, ...tags(c)] : []));
}

test("entfernt Navigation, Styles und Einbettungen", () => {
  const tree = run([
    el("form", { action: "https://evil.example" }, [el("button", { formAction: "https://evil.example" }, [text("Klick")])]),
    el("meta", { httpEquiv: "refresh", content: "0;url=https://evil.example" }),
    el("base", { href: "https://evil.example" }),
    el("style", {}, [text("body{display:none}")]),
    el("link", { rel: "stylesheet", href: "https://evil.example/x.css" }),
    el("object", { data: "https://evil.example" }),
    el("map", {}, [el("area", { href: "https://evil.example" })]),
    el("iframe", { srcDoc: "<p>x</p>" }),
    el("iframe", { src: "https://evil.example/frame" }),
  ]);
  assert.deepEqual(tags(tree), []);
  // Text aus Formular-Knöpfen bleibt lesbar
  assert.equal(JSON.stringify(tree).includes("Klick"), true);
});

test("entfernt gefährliche Attribute, behält normalen Inhalt", () => {
  const tree = run([
    el("div", { style: "position:fixed;inset:0", onClick: "x()", className: ["box"] }, [
      el("a", { href: "https://modrinth.com", ping: "https://evil.example" }, [text("Link")]),
      el("img", { src: "https://cdn.modrinth.com/a.png", alt: "Bild" }),
    ]),
    el("iframe", { src: "https://www.youtube.com/embed/abc" }),
  ]);
  const div = tree.children![0];
  assert.equal(div.properties!.style, undefined);
  assert.equal(div.properties!.onClick, undefined);
  assert.deepEqual(div.properties!.className, ["box"]);
  const link = div.children![0];
  assert.equal(link.properties!.href, "https://modrinth.com");
  assert.equal(link.properties!.ping, undefined);
  assert.deepEqual(tags(tree), ["div", "a", "img", "iframe"]);
});

test("Bilder nur per https aus dem Internet", () => {
  const bad = [
    "http://asset.localhost/%5C%5Cevil.example%5Cs%5Cx.png",
    "https://asset.localhost/%5C%5Cevil.example%5Cs%5Cx.png",
    "https:\\\\asset.localhost\\x",
    "https://asset.localhost./x",
    "asset://localhost/%5C%5Cevil.example%5Cs%5Cx.png",
    "file://evil.example/s/x.png",
    "\\\\evil.example\\s\\x.png",
    "//evil.example/s/x.png",
    "http://evil.example/x.png",
    "http://ipc.localhost/x",
    "https://localhost/x",
    "data:image/png;base64,AAAA",
    "x.png",
    "",
  ];
  for (const src of bad) {
    const tree = run([
      el("img", { src }), el("img", { srcSet: `https://cdn.modrinth.com/a.png 1x, ${src || "x"} 2x` }), el("video", { src, poster: src }),
      el("picture", {}, [el("source", { srcSet: [src] })]), el("table", { background: src }),
    ]);
    const left = JSON.stringify(tree).match(/"(src|srcSet|poster|background)":/g);
    assert.equal(left, null, src);
  }
  const good = "https://cdn.modrinth.com/data/x/a%20b.png?x=1,2";
  const tree = run([el("img", { src: ` ${good}`, srcSet: "https://i.imgur.com/a.png 1x, https://i.imgur.com/b.png 1.5x", width: 10 })]);
  assert.deepEqual(Object.keys(tree.children![0].properties!), ["src", "srcSet", "width"]);
});
