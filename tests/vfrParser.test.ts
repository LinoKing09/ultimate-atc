import { describe, expect, it } from "vitest";
import {
  parseTransmission,
  type ParserContext,
} from "../src/core/phraseology/parser";
import { formatCommand } from "../src/core/phraseology/format";

const ICAO: ParserContext = {
  callsigns: ["DEABC", "DEXYZ", "DLH5AB"],
  taxiways: new Set(["A", "B", "K", "L", "M", "N"]),
  vfrPoints: new Set(["E", "W", "S", "L", "O"]),
  parkingAreas: new Map([["GA2", "apron GA2"]]),
  vfrSquawk: "7000",
};
const FAA: ParserContext = {
  callsigns: ["N353HH", "N12AB"],
  taxiways: new Set(["A", "A1", "A2", "A3", "A4"]),
  vfrPoints: new Set(["NORTH", "SOUTH", "WEST"]),
  parkingAreas: new Map([["FBO", "the FBO"]]),
  vfrSquawk: "1200",
};

const cmds = (text: string, ctx = ICAO) => {
  const r = parseTransmission(text, ctx);
  expect(r.unparsed, text).toEqual([]);
  return r.commands;
};

describe("VFR phraseology (ICAO)", () => {
  it("reads the entry clearance with a reporting point and an altitude limit", () => {
    expect(
      cmds("DEABC, enter control zone via echo, not above 3000 feet"),
    ).toEqual([{ type: "vfrEnter", point: "E", notAboveFt: 3000 }]);
    expect(cmds("DEABC cleared to enter the control zone via sierra")).toEqual([
      { type: "vfrEnter", point: "S" },
    ]);
    expect(
      cmds(
        "DEABC enter control zone, not above altitude two thousand five hundred feet",
      ),
    ).toEqual([{ type: "vfrEnter", notAboveFt: 2500 }]);
  });

  it("reads joining the circuit and straight-in", () => {
    expect(cmds("DEABC join left downwind runway 25")).toEqual([
      { type: "vfrJoin", leg: "downwind", side: "left", runway: "25" },
    ]);
    expect(cmds("DEABC join right-hand downwind runway 07")).toEqual([
      { type: "vfrJoin", leg: "downwind", side: "right", runway: "07" },
    ]);
    expect(cmds("DEABC join base runway 25")).toEqual([
      { type: "vfrJoin", leg: "base", runway: "25" },
    ]);
    expect(cmds("DEABC make straight-in approach runway 25")).toEqual([
      { type: "vfrJoin", leg: "final", runway: "25" },
    ]);
  });

  it("reads reports, extend, base, orbits", () => {
    expect(cmds("DEABC report downwind")).toEqual([
      { type: "vfrReport", what: "downwind" },
    ]);
    expect(cmds("DEABC report final")).toEqual([
      { type: "vfrReport", what: "final" },
    ]);
    expect(cmds("DEABC report echo")).toEqual([
      { type: "vfrReport", what: "point", point: "E" },
    ]);
    expect(cmds("DEABC extend downwind, I will call your base")).toEqual([
      { type: "extendDownwind" },
    ]);
    expect(cmds("DEABC turn base now")).toEqual([{ type: "turnBase" }]);
    expect(cmds("DEABC make one orbit right")).toEqual([
      { type: "orbit", side: "right" },
    ]);
    expect(cmds("DEABC make one orbit to the left")).toEqual([
      { type: "orbit", side: "left" },
    ]);
  });

  it("reads circuits, touch-and-go and the full stop landing", () => {
    expect(cmds("DEABC make right-hand circuits runway 07")).toEqual([
      { type: "circuit", side: "right", runway: "07" },
    ]);
    expect(cmds("DEABC runway 25 cleared touch and go")).toEqual([
      { type: "touchAndGo", runway: "25" },
    ]);
    expect(cmds("DEABC cleared touch and go runway 25")).toEqual([
      { type: "touchAndGo", runway: "25" },
    ]);
    expect(cmds("DEABC cleared to land runway 25")).toEqual([
      { type: "land", runway: "25" },
    ]);
  });

  it("reads leaving the zone, the frequency change and squawk VFR", () => {
    expect(cmds("DEABC leave control zone via whiskey")).toEqual([
      { type: "vfrLeave", point: "W" },
    ]);
    expect(cmds("DEABC squawk VFR")).toEqual([
      { type: "squawk", code: "7000" },
    ]);
    expect(cmds("DEABC squawk 7000, frequency change approved")).toEqual([
      { type: "squawk", code: "7000" },
      { type: "handoff" },
    ]);
  });

  it("reads following the traffic ahead", () => {
    expect(cmds("DEABC number 2, follow the Cessna on downwind")).toEqual([
      { type: "sequence", number: 2 },
      { type: "follow", callsign: "", traffic: "cessna" },
    ]);
    expect(cmds("DEABC number 2 follow DEXYZ")).toEqual([
      { type: "sequence", number: 2 },
      { type: "follow", callsign: "DEXYZ" },
    ]);
  });

  it("reads taxiing to a parking area", () => {
    expect(cmds("DEABC taxi to apron GA2 via N")).toEqual([
      {
        type: "taxi",
        destination: { kind: "stand", stand: "GA2", label: "apron GA2" },
        via: ["N"],
        holdShort: [],
        cross: [],
      },
    ]);
    expect(cmds("DEABC taxi to apron golf alpha 2 via N")[0]).toMatchObject({
      destination: { kind: "stand", stand: "GA2" },
    });
    expect(cmds("DEABC taxi to stand 104 via N")[0]).toMatchObject({
      destination: { kind: "stand", stand: "104" },
    });
  });

  it("formats the instructions as they are said", () => {
    const say = (text: string) => cmds(text).map(formatCommand).join(", ");
    expect(say("DEABC enter control zone via echo, not above 3000 feet")).toBe(
      "enter control zone via ECHO, not above 3000 feet",
    );
    expect(say("DEABC join left downwind runway 25")).toBe(
      "join left downwind runway 25",
    );
    expect(say("DEABC leave control zone via whiskey")).toBe(
      "leave control zone via WHISKEY",
    );
  });
});

describe("VFR phraseology (FAA)", () => {
  it("reads pattern entries and closed traffic", () => {
    expect(cmds("N353HH enter left downwind runway 19", FAA)).toEqual([
      { type: "vfrJoin", leg: "downwind", side: "left", runway: "19" },
    ]);
    expect(cmds("N353HH make left closed traffic runway 19", FAA)).toEqual([
      { type: "circuit", side: "left", runway: "19" },
    ]);
    expect(cmds("N353HH make closed traffic", FAA)).toEqual([
      { type: "circuit" },
    ]);
    expect(cmds("N353HH report midfield left downwind", FAA)).toEqual([
      { type: "vfrReport", what: "downwind" },
    ]);
    expect(cmds("N353HH make a right three sixty", FAA)).toEqual([
      { type: "orbit", side: "right" },
    ]);
    expect(cmds("N353HH runway 19, cleared for the option", FAA)).toEqual([
      { type: "touchAndGo", runway: "19", option: true },
    ]);
    expect(cmds("N353HH report two mile final", FAA)).toEqual([
      { type: "vfrReport", what: "final" },
    ]);
  });

  it("reads the departure direction, squawk VFR and the FBO", () => {
    expect(cmds("N353HH left turn southbound approved", FAA)).toEqual([
      { type: "vfrLeave", point: "SOUTH" },
    ]);
    expect(cmds("N353HH right turn to the west approved", FAA)).toEqual([
      { type: "vfrLeave", point: "WEST" },
    ]);
    expect(cmds("N353HH squawk VFR", FAA)).toEqual([
      { type: "squawk", code: "1200" },
    ]);
    expect(cmds("N353HH taxi to the FBO via A", FAA)).toEqual([
      {
        type: "taxi",
        destination: { kind: "stand", stand: "FBO", label: "the FBO" },
        via: ["A"],
        holdShort: [],
        cross: [],
      },
    ]);
  });

  it("keeps the IFR phrases unchanged", () => {
    expect(cmds("N12AB turn left heading 270", FAA)).toEqual([
      { type: "heading", heading: 270, turn: "left" },
    ]);
    expect(cmds("N12AB runway 19 cleared for takeoff", FAA)).toEqual([
      { type: "takeoff", runway: "19" },
    ]);
    expect(cmds("DLH5AB enter runway 25 and backtrack")).toEqual([
      { type: "lineUp", backtrack: true, runway: "25" },
    ]);
  });
});

describe("VFR examples of the in-app help and the tutorial", () => {
  // The phrases of the help tables (src/ui/dialogs.ts, VFR_REFERENCE / FAA_VFR_REFERENCE) and the tutorial's last step.
  const ICAO_HELP = [
    "enter control zone via sierra, not above 3000 feet, report sierra",
    "join left downwind runway 25, report downwind",
    "join right base runway 25",
    "make straight-in runway 25",
    "report downwind",
    "report base",
    "report final",
    "report echo",
    "cleared touch and go runway 25",
    "cleared for the option",
    "runway 25, cleared to land",
    "extend downwind, I will call your base",
    "turn base now",
    "number 2, follow the Cessna on downwind",
    "number 2, follow DEXYZ",
    "make one orbit right",
    "make right-hand circuits",
    "leave control zone via whiskey",
    "leave control zone via lima",
    "squawk VFR, frequency change approved",
    "contact ground",
  ];
  const FAA_HELP = [
    "enter left downwind runway 19",
    "make straight-in runway 19",
    "enter right base runway 19",
    "report midfield left downwind",
    "report two mile final",
    "make left closed traffic",
    "make a right three sixty",
    "runway 19, cleared for the option",
    "left turn southbound approved",
    "southbound departure approved",
    "frequency change approved",
  ];
  it("are all understood", () => {
    for (const p of ICAO_HELP)
      expect(cmds(`DEABC ${p}`).length, p).toBeGreaterThan(0);
    for (const p of FAA_HELP)
      expect(cmds(`N353HH ${p}`, FAA).length, p).toBeGreaterThan(0);
  });
});
