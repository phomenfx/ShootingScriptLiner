import { beforeEach, describe, expect, it } from "vitest";
import { createScene, createShot } from "../model/defaults";
import { addScene, addShot } from "../model/edits";
import { itemId } from "../model/schedule";
import { addSetup, createSetup, linkShots } from "../model/setups";
import { onSetNow } from "../stores/onSet";
import { freshProject, replaceProject, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import * as commands from ".";

const session = () => useSessionStore.getState();
const project = () => useProjectStore.getState().project;
const picked = () => commands.pickedIn("shot");
const order = ["a", "b", "c", "d"];
const ctrl = { shift: false, toggle: true };
const shift = { shift: true, toggle: false };

/** Setup x has a and b, and c and d are on their own. */
beforeEach(() => {
  const start = freshProject();
  const edits = [addScene({ ...createScene(), id: "k" }), ...order.map((id) => addShot("k", { ...createShot(start), id })), addSetup("k", { ...createSetup("1-1"), id: "x" }), linkShots(["a", "b"], "x")];
  replaceProject(edits.reduce((p, edit) => edit(p), start));
  session().reset();
});

describe("picking rows", () => {
  it("runs from the last row clicked, even as the run changes", () => {
    commands.pick("shot", "b", order);
    commands.pick("shot", "d", order, shift);
    expect(picked()).toEqual(["b", "c", "d"]);
    commands.pick("shot", "a", order, shift);
    expect(picked()).toEqual(["a", "b"]);
    commands.pick("shot", "d", order, ctrl);
    expect(picked()).toEqual(["a", "b", "d"]);
    commands.pick("shot", "c", order);
    expect(picked()).toEqual(["c"]);
  });

  it("runs from one of the picked that was clicked again", () => {
    commands.pick("shot", "a", order);
    commands.pick("shot", "c", order, shift);
    commands.pickFrom("b");
    commands.pick("shot", "d", order, shift);
    expect(picked()).toEqual(["b", "c", "d"]);
  });

  it("runs from what was picked somewhere else since", () => {
    commands.pick("shot", "a", order);
    session().select("shot", "c");
    commands.pick("shot", "d", order, shift);
    expect(picked()).toEqual(["c", "d"]);
  });
});

describe("dragging one of several picked shots", () => {
  beforeEach(() => {
    session().setTableOf("schedule");
    commands.showTab("table");
  });

  it("brings the others, in the order they are shot", () => {
    commands.setDay(["c", "a", "d"], "new");
    session().selectMany("shot", ["d", "a", "c"]);
    const items = project().days![0]!.items.map(itemId);
    expect(commands.draggedWith([items[0]!])).toEqual(items);
  });

  it("takes only its own when it isn't one of them", () => {
    session().selectMany("shot", ["a", "c"]);
    expect(commands.draggedWith(["d"], true)).toEqual(["d"]);
    expect(commands.draggedWith(["a", "b"], true)).toEqual(["a", "b"]);
    expect(commands.draggedWith(["c"], true)).toEqual(["a", "c"]);
  });
});

describe("picking several on set", () => {
  const up = () => onSetNow(project(), session()).found?.shot.id;
  beforeEach(() => {
    commands.setDay(order, "new");
    commands.showTab("onset");
    commands.pickSetShot("c");
  });

  it("keeps the shot that is up while it is one of them", () => {
    commands.pickSetShots("a", order, shift);
    expect([up(), picked()]).toEqual(["c", ["c", "a", "b"]]);
    commands.pickSetShots("b", order, ctrl);
    expect([up(), picked()]).toEqual(["c", ["c", "a"]]);
  });
});
