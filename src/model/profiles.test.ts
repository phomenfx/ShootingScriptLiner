import { beforeEach, describe, expect, it } from "vitest";
import { usePrefsStore, type PrefsValues } from "../stores/prefsStore";
import { freshProject } from "../stores/projectStore";
import { sampleCaption, shotCaption } from "./captions";
import { createProject, createScene, createShot } from "./defaults";
import { findShot } from "./edits";
import { applyProfile, BUILT_IN_PROFILES, nameProblem, namedProfileEdit, profileChanged, profileFrom } from "./profiles";
import { fieldOn, FIELD_GROUPS } from "./shotFields";
import type { Project } from "./types";

/** A project with its own look, and things of its film. */
function styled(): Project {
  const p = createProject();
  p.name = "The Last Roll";
  p.settings = {
    ...p.settings,
    general: { ...p.settings.general, clock: "24" },
    captions: { ...p.settings.captions, dateFormat: "m/d/yy", fields: p.settings.captions.fields.map((f) => ({ ...f, print: f.id === "shotNumber" })) },
    fieldsOff: ["iso", "custom:mine"],
    customFields: [{ id: "custom:mine", label: "Mine", kind: "text" }],
    suggestions: { props: ["Projector"], castAdded: ["Dell"], movement: ["Pan"] },
    lists: { tags: [{ key: "custom:crane", label: "Crane" }] },
  };
  return p;
}

beforeEach(() => usePrefsStore.setState({ profiles: [], newProfile: "Basics" }));

describe("settings profiles", () => {
  it("keep the look and leave the film out", () => {
    const { settings } = profileFrom(styled(), " Mine ", {});
    expect(settings.fieldsOff).toEqual(["iso"]);
    expect(settings.suggestions).toMatchObject({ movement: ["Pan"] });
    expect(JSON.stringify(settings)).not.toMatch(/Projector|Dell|Last Roll|custom:mine/);
  });

  it("change a project's look and keep what is the film's", () => {
    const profile = profileFrom(styled(), "Mine", {});
    const film = createProject();
    film.scenes = [{ ...createScene(), shots: [{ ...createShot(film), tags: ["night"] }] }];
    film.settings = { ...film.settings, fieldsOff: ["custom:own", "lut"], suggestions: { cast: ["Rae"], wardrobe: ["Coat"], movement: ["Dolly"] }, lists: { tags: [{ key: "night", label: "Night" }, { key: "unused", label: "Unused" }] } };
    const after = applyProfile(profile)(film);
    expect(after.name).toBe(film.name);
    expect(after.scenes).toBe(film.scenes);
    expect(after.settings.profile).toBe("Mine");
    expect(after.settings.fieldsOff).toEqual(["iso", "custom:own"]);
    expect(after.settings.suggestions).toMatchObject({ cast: ["Rae"], wardrobe: ["Coat"], movement: ["Pan"] });
    // A tag a shot has stays, so it keeps its name.
    expect(after.settings.lists.tags!.map((tag) => tag.key)).toEqual(["custom:crane", "night"]);
    expect(after.settings.general.clock).toBe("24");
  });

  it("change typed shot numbers with their style", () => {
    const from = createProject();
    from.settings.general.shotIdStyle = "decimal";
    const film = createProject();
    film.scenes = [{ ...createScene(), shots: [{ ...createShot(film), number: "C" }] }];
    expect(applyProfile(profileFrom(from, "Mine", {}))(film).scenes[0]!.shots[0]!.number).toBe("3");
  });

  it("know when the project has moved on from its profile", () => {
    const profile = profileFrom(styled(), "Mine", {});
    const after = applyProfile(profile)(createProject());
    expect(profileChanged(after, [profile])).toBe(false);
    expect(profileChanged({ ...after, settings: { ...after.settings, fieldsOff: [] } }, [profile])).toBe(true);
    // Lists grow by themselves as things are typed.
    expect(profileChanged({ ...after, settings: { ...after.settings, suggestions: { movement: ["Pan", "Tilt"] } } }, [profile])).toBe(false);
    expect(profileChanged(createProject(), [profile])).toBe(false);
  });

  it("come built in as columns only", () => {
    const all = FIELD_GROUPS.flatMap((group) => group.ids);
    for (const { name, columns } of BUILT_IN_PROFILES) {
      expect(columns.filter((id) => !all.includes(id))).toEqual([]);
      const before = styled();
      const after = namedProfileEdit([], name)!(before);
      expect(all.filter((id) => fieldOn(after, id)).sort()).toEqual([...columns].sort());
      expect({ ...after.settings, fieldsOff: [], profile: "" }).toEqual({ ...before.settings, fieldsOff: [], profile: "" });
      expect(after.settings.fieldsOff).toContain("custom:mine");
      expect(profileChanged(after, [])).toBe(false);
    }
    expect(nameProblem([], "basics")).toMatch(/built-in/);
  });

  it("start new projects: Basics, until another is chosen", () => {
    expect(freshProject().settings.profile).toBe("Basics");
    expect(fieldOn(freshProject(), "iso")).toBe(false);
    usePrefsStore.getState().saveProfile(profileFrom(styled(), "Mine", {}));
    usePrefsStore.getState().setNewProfile("Mine");
    expect(freshProject().settings).toMatchObject({ profile: "Mine", captions: { dateFormat: "m/d/yy" } });
    usePrefsStore.getState().deleteProfile("Mine");
    expect(usePrefsStore.getState().newProfile).toBe("Basics");
  });

  it("take over the default columns and lists saved before there were profiles", () => {
    const { merge } = usePrefsStore.persist.getOptions();
    const read = (saved: unknown) => merge!(saved, usePrefsStore.getState()) as PrefsValues;
    const { profiles, newProfile } = read({ fieldsOffDefaults: ["iso"], suggestionDefaults: { movement: ["Pan"] } });
    expect(newProfile).toBe("My defaults");
    expect(profiles[0]!.settings).toMatchObject({ fieldsOff: ["iso"], suggestions: { movement: ["Pan"] } });
    expect(read({ fieldsOffDefaults: [], suggestionDefaults: {} })).toMatchObject({ profiles: [], newProfile: "Basics" });
    // Saved ones come back as they were, and a broken one doesn't stop the rest.
    expect(read({ profiles: [null, { name: "Bad", settings: 3 }, ...profiles], newProfile }).profiles).toEqual([expect.objectContaining({ name: "Bad" }), ...profiles]);
    expect(read({ profiles: [], newProfile: "Gone" }).newProfile).toBe("Basics");
  });
});

describe("the sample caption", () => {
  it("stands for no film in particular", () => {
    const p = createProject();
    p.settings.captions.fields = p.settings.captions.fields.map((field) => ({ ...field, print: ["shotNumber", "type", "subject", "movement"].includes(field.id), ...(field.id === "movement" ? { divider: "parens" as const } : {}) }));
    expect(sampleCaption(p)).toBe("1A-WS Subject 1 & Subject 2 (Movement)");
    p.settings.general.shotIdStyle = "decimal";
    p.settings.fieldsOff = ["movement"];
    expect(sampleCaption(p)).toBe("1.1-WS Subject 1 & Subject 2");
  });
});

describe("the default divider", () => {
  it("joins only the fields that aren't in the captions", () => {
    const p = createProject();
    p.scenes = [{ ...createScene(), shots: [{ ...createShot(p), id: "a", type: "WS", subject: "Rae", angle: "Low", print: { angle: true } }] }];
    expect(shotCaption(p, findShot(p, "a")!)).toBe("1A-WS-Low Rae");
    p.settings.captions.defaultDivider = "brackets";
    expect(shotCaption(p, findShot(p, "a")!)).toBe("1A-WS [Low] Rae");
  });
});
