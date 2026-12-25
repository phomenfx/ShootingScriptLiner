/* For tests: runs a hook, or draws a component, without a browser. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useAssetStore } from "../lib/assetStore";
import { usePrefsStore } from "../stores/prefsStore";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

const STORES = [useProjectStore, useSessionStore, usePrefsStore, useAssetStore];
/** Drawn without a browser, components are given what a store started with. These tests want what is in it now. */
const catchUp = () => STORES.forEach((store) => Object.assign(store.getInitialState(), store.getState()));

/** What a hook returns when it is drawn once. Its refs keep working, but it isn't drawn again when its state changes. */
export function runHook<T>(use: () => T): T {
  let result!: T;
  catchUp();
  renderToStaticMarkup(
    createElement(() => {
      result = use();
      return null;
    })
  );
  return result;
}

export function markupOf(node: ReactNode): string {
  catchUp();
  return renderToStaticMarkup(createElement("svg", null, node));
}
