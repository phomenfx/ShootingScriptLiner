import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { readProjectFile } from "./projectFiles";
import { NOT_A_PROJECT, readProjectJson } from "./readProject";

describe("a file that is not a project", () => {
  it("gets plain words, whatever it is", async () => {
    await expect(readProjectFile(new File(["%PDF-1.7"], "Script.PDF"))).rejects.toThrow(/PDF, not a project.*Import script PDF/);
    await expect(readProjectFile(new File(["hello"], "p.zip"))).rejects.toThrow(/damaged/);
    const zip = new JSZip().file("notes.txt", "hello");
    await expect(readProjectFile(new File([await zip.generateAsync({ type: "arraybuffer" })], "p.zip"))).rejects.toThrow(/not a project/);
    for (const json of ["hello", "[]", "3"]) expect(() => readProjectJson(json)).toThrow(NOT_A_PROJECT);
  });
});
