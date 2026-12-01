import type { CSSProperties } from "react";
import "../styles/tables.css";
import type { DrawnSeat, TableDrawing as Drawing } from "../model/table-drawing";
import type { TableStatus } from "../model/table";

type TableDrawingProps = Readonly<{
  drawing: Drawing & { box: { x: number; y: number; width: number; height: number } };
  status: TableStatus;
  /** Place of the table on the screen; its chairs arrive in that order. */
  order: number;
}>;

/** The picture of a table. Everything it shows is also written on the card. */
export function TableDrawing({ drawing, status, order }: TableDrawingProps) {
  const { x, y, width, height } = drawing.box;
  return (
    <svg
      aria-hidden="true"
      className="table-drawing max-h-[150px] max-w-full"
      data-status={status}
      viewBox={[x, y, width, height].map((value) => value.toFixed(1)).join(" ")}
      width={Math.round(width)}
      height={Math.round(height)}
      style={{ "--table-order": order } as CSSProperties}
    >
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
    </svg>
  );
}

function Seats({ seats }: Readonly<{ seats: readonly DrawnSeat[] }>) {
  return seats.map(({ index, faces, from }) => (
    <g
      key={index}
      className="seat"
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
