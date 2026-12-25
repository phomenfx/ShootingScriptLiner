import * as commands from "../../commands";
import * as edits from "../../model/edits";
import type { ImageMark, Project } from "../../model/types";
import { applyDrawing } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { SizeGroup } from "./drawnParts";
import { Field, Footer, FooterButton, Group, SizeRow } from "./parts";

const apply = applyDrawing;

/** An image on the script: its file, replacing the picture, and its size. It keeps its shape. */
export function ImageInspector({ project, image }: { project: Project; image: ImageMark }) {
  const asset = project.assets.find((a) => a.id === image.assetId);
  const ratio = asset && asset.widthPx > 0 ? asset.heightPx / asset.widthPx : 1;
  const update = (patch: Partial<ImageMark>) => apply(edits.updateMark(image.id, (m) => (m.kind === "image" ? { ...m, ...patch } : m)));

  const replace = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".jpg,.jpeg,.png,image/jpeg,image/png";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const next = await commands.storePicture(file);
      if (!next) return;
      breakUndoGroup();
      apply((p) =>
        edits.updateMark(image.id, (m) => (m.kind === "image" ? { ...m, assetId: next.id } : m))({
          ...p,
          assets: [...p.assets, next],
        })
      );
      breakUndoGroup();
    };
    input.click();
  };

  return (
    <>
      <div className="pf-scroll pf-drawn">
        <Group name="image-file" title="Image">
          <Field label="File">
            <p className="pf-readonly">
              {asset?.name || "Image"}
              {asset ? ` · ${asset.widthPx} × ${asset.heightPx} px` : ""}
            </p>
          </Field>
          <FooterButton onClick={replace}>Replace picture…</FooterButton>
        </Group>
        <SizeGroup>
          <SizeRow name="Width" label="Image width" value={Math.round(image.widthPt)} min={8} top={612} unit="len" onChange={(widthPt) => widthPt && update({ widthPt })} />
          <SizeRow name="Height" label="Image height" value={Math.round(image.widthPt * ratio)} min={8} top={792} unit="len" onChange={(heightPt) => heightPt && update({ widthPt: heightPt / ratio })} />
        </SizeGroup>
      </div>
      <Footer>
        <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
        <FooterButton danger onClick={commands.deleteSelection}>
          Delete
        </FooterButton>
      </Footer>
    </>
  );
}
