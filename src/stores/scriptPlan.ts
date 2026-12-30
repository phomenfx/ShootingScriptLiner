/* Where the scenes start on the script that is open, read from its text, for the length of each. */
import { create } from "zustand";
import { scenePages, type ScenePages, type ScriptPlan } from "../model/scenePages";
import { useProjectStore } from "./projectStore";

export const useScriptPlan = create<{ plan: ScriptPlan | null }>(() => ({ plan: null }));

export const useScenePages = (): ScenePages => {
  const plan = useScriptPlan((s) => s.plan);
  return useProjectStore((s) => scenePages(s.project, plan));
};

export const scenePagesNow = (): ScenePages => scenePages(useProjectStore.getState().project, useScriptPlan.getState().plan);
