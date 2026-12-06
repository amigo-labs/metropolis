// The HUD's digit writer (render/hud/hudDom.ts): the original's "%0Nld" and
// "%ld" written into text nodes that exist from the start. No DOM here: a text
// node is anything with a `data`.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { hudNumber } from "../src/render/hud/hudDom";

interface FakeText {
  data: string;
  writes: number;
}

const realDocument = (globalThis as { document?: unknown }).document;
const nodes: FakeText[] = [];

beforeAll(() => {
  (globalThis as { document?: unknown }).document = {
    createTextNode(text: string): FakeText {
      let data = text;
      const node = {
        writes: 0,
        get data() {
          return data;
        },
        set data(v: string) {
          data = v;
          node.writes++;
        },
      };
      nodes.push(node);
      return node;
    },
  };
});
afterAll(() => {
  (globalThis as { document?: unknown }).document = realDocument;
});

function field(max: number) {
  nodes.length = 0;
  const number = hudNumber({ appendChild: (n: unknown) => n } as unknown as Node, max);
  const mine = nodes.slice();
  return {
    number,
    text: () => mine.map((n) => n.data).join(""),
    writes: () => mine.reduce((sum, n) => sum + n.writes, 0),
  };
}

describe("hudNumber", () => {
  test('pads like "%03ld" and grows past the pad', () => {
    const f = field(5);
    f.number.set(7, 3);
    expect(f.text()).toBe("007");
    f.number.set(120, 3);
    expect(f.text()).toBe("120");
    f.number.set(1234, 3);
    expect(f.text()).toBe("1234");
    f.number.set(40, 3);
    expect(f.text()).toBe("040");
  });

  test('unpadded is "%ld": one digit for zero, none in front', () => {
    const f = field(4);
    f.number.set(0, 0);
    expect(f.text()).toBe("0");
    f.number.set(31, 0);
    expect(f.text()).toBe("31");
    f.number.set(-5, 0);
    expect(f.text()).toBe("0");
  });

  test("writes only the digits that changed", () => {
    const f = field(3);
    f.number.set(120, 3);
    const before = f.writes();
    f.number.set(120, 3);
    expect(f.writes()).toBe(before);
    f.number.set(121, 3);
    expect(f.writes()).toBe(before + 1);
  });
});
