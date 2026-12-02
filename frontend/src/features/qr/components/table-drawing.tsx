import type { CSSProperties } from "react";
import "../styles/tables.css";
import { planScale, type DrawnSeat, type TableDrawing as Drawing } from "../model/table-drawing";
import type { TableStatus } from "../model/table";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

type TableDrawingProps = Readonly<{
  drawing: Drawing & { box: Box };
  status: TableStatus;
  /** Place of the table on the screen; its chairs arrive in that order. */
  order: number;
}>;

export const viewBoxOf = ({ x, y, width, height }: Box) =>
  [x, y, width, height].map((value) => value.toFixed(1)).join(" ");

/** The picture of a table. Everything it shows is also written on the card. */
export function TableDrawing({ drawing, status, order }: TableDrawingProps) {
  const { width, height } = drawing.box;
  return (
    <svg
      aria-hidden="true"
      className="table-drawing max-h-[150px] max-w-full"
      data-status={status}
      data-scale={planScale}
      viewBox={viewBoxOf(drawing.box)}
      width={Math.round(width)}
      height={Math.round(height)}
      style={{ "--table-order": order } as CSSProperties}
    >
      <DrawnTable drawing={drawing} />
    </svg>
  );
}

/** What is in the picture, for an `svg` with the class `table-drawing`. */
export function DrawnTable({ drawing }: Readonly<{ drawing: Drawing }>) {
  return (
    <>
      <path className="shade" d={drawing.shadow} />
      <Seats seats={drawing.behind} />
      {drawing.faces.map((face, index) => (
        <path key={index} className={face.className} d={face.d} />
      ))}
      {drawing.grain.map((d) => (
        <path key={d} className="grain" d={d} />
      ))}
      {drawing.plates.map((transform) => (
        <g key={transform} transform={transform}>
          <circle className="plate" r="0.11" />
          <circle className="plate-rim" r="0.068" />
        </g>
      ))}
      {drawing.label && (
        <g transform={drawing.label.transform}>
          {drawing.label.lines.map((line) => (
            <text key={line.y} y={line.y.toFixed(3)} fontSize={drawing.label?.size.toFixed(3)}>
              {line.text}
            </text>
          ))}
        </g>
      )}
      <Seats seats={drawing.inFront} />
    </>
  );
}

function Seats({ seats }: Readonly<{ seats: readonly DrawnSeat[] }>) {
  return seats.map(({ index, faces, opacity, from }) => (
    <g
      key={index}
      className="seat"
      opacity={opacity}
      style={
        {
          "--seat-order": index,
          "--from-x": `${from.x.toFixed(1)}px`,
          "--from-y": `${from.y.toFixed(1)}px`,
        } as CSSProperties
      }
    >
      {faces.map((face, position) => (
        <path key={position} className={face.className} d={face.d} />
      ))}
    </g>
  ));
}
