import {
  Bold,
  Code,
  Columns3,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Plus,
  Rows3,
  Table as TableIcon,
  Underline,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buildEmailTableHtml } from "./emailTemplateUtils";
import { sanitizeEmailHtml } from "./sanitizeEmailHtml";

const TEMPLATE_VARIABLES = [
  { label: "Nombre", token: "{{first_name}}" },
  { label: "Apellido", token: "{{last_name}}" },
  { label: "Institución", token: "{{company}}" },
  { label: "Programa", token: "{{custom.programa_posgrado}}" },
  { label: "Nivel", token: "{{custom.nivel_posgrado}}" },
  { label: "Modalidad", token: "{{custom.modalidad}}" },
  { label: "Cohorte", token: "{{custom.cohorte}}" },
];

interface RichEmailEditorProps {
  value: string;
  onChange: (html: string) => void;
  minHeightClass?: string;
  showVariables?: boolean;
  allowHtmlToggle?: boolean;
  placeholder?: string;
}

export const RichEmailEditor = ({
  value,
  onChange,
  minHeightClass = "min-h-[160px] max-h-[300px]",
  showVariables = false,
  allowHtmlToggle = false,
  placeholder,
}: RichEmailEditorProps) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>("");
  const prevHtmlModeRef = useRef<boolean>(false);
  const [showTableBuilder, setShowTableBuilder] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [tableHeader, setTableHeader] = useState(true);
  const [htmlMode, setHtmlMode] = useState(false);

  useEffect(() => {
    const returningFromHtmlMode = prevHtmlModeRef.current && !htmlMode;
    prevHtmlModeRef.current = htmlMode;

    if (htmlMode || !editorRef.current) return;
    if (returningFromHtmlMode || value !== lastHtmlRef.current) {
      const sanitized = sanitizeEmailHtml(value || "");
      editorRef.current.innerHTML = sanitized;
      lastHtmlRef.current = value || "";
    }
  }, [value, htmlMode]);

  const emitChange = () => {
    if (!editorRef.current) return;
    const nextHtml = editorRef.current.innerHTML;
    lastHtmlRef.current = nextHtml;
    onChange(nextHtml);
  };

  const applyFormat = (command: string, cmdValue?: string) => {
    if (htmlMode || !editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, cmdValue);
    emitChange();
  };

  const handleInsertLink = () => {
    if (htmlMode) return;
    const url = window.prompt("Ingresa la URL del enlace (https://...):");
    if (url && url.trim()) {
      applyFormat("createLink", url.trim());
    }
  };

  const handleInsertTable = () => {
    const html = buildEmailTableHtml(tableRows, tableCols, tableHeader);
    if (htmlMode) {
      onChange(`${value}${value ? "\n" : ""}${html}`);
      setShowTableBuilder(false);
      return;
    }
    if (!editorRef.current) return;
    editorRef.current.focus();
    const inserted = document.execCommand("insertHTML", false, html);
    if (!inserted) {
      editorRef.current.innerHTML += html;
    }
    emitChange();
    setShowTableBuilder(false);
  };

  const findActiveTableContext = (): {
    table: HTMLTableElement | null;
    row: HTMLTableRowElement | null;
    cellIndex: number;
  } => {
    if (!editorRef.current) return { table: null, row: null, cellIndex: -1 };
    const sel = window.getSelection();
    let node: Node | null = sel?.anchorNode ?? null;
    let cell: HTMLTableCellElement | null = null;
    let row: HTMLTableRowElement | null = null;
    let table: HTMLTableElement | null = null;

    while (node && node !== editorRef.current) {
      if (node instanceof HTMLElement) {
        if (!cell && (node.tagName === "TD" || node.tagName === "TH")) {
          cell = node as HTMLTableCellElement;
        }
        if (!row && node.tagName === "TR") {
          row = node as HTMLTableRowElement;
        }
        if (!table && node.tagName === "TABLE") {
          table = node as HTMLTableElement;
          break;
        }
      }
      node = node.parentNode;
    }

    if (!table) {
      const tables = editorRef.current.querySelectorAll("table");
      table = (tables[tables.length - 1] as HTMLTableElement) ?? null;
    }
    if (!row && table) {
      const rows = table.querySelectorAll("tr");
      row = (rows[rows.length - 1] as HTMLTableRowElement) ?? null;
    }

    return {
      table,
      row,
      cellIndex: cell ? cell.cellIndex : -1,
    };
  };

  const handleAddRow = () => {
    if (htmlMode) return;
    const { table, row } = findActiveTableContext();
    if (!table) return;
    const tbody =
      table.tBodies[0] || table.appendChild(document.createElement("tbody"));
    const colCount = row?.cells.length || table.rows[0]?.cells.length || 2;
    const newRow = document.createElement("tr");
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement("td");
      td.setAttribute("style", "border:1px solid #d1d5db;padding:8px;");
      td.innerHTML = "&nbsp;";
      newRow.appendChild(td);
    }
    if (row && row.parentElement === tbody && row.nextSibling) {
      tbody.insertBefore(newRow, row.nextSibling);
    } else {
      tbody.appendChild(newRow);
    }
    emitChange();
  };

  const handleRemoveRow = () => {
    if (htmlMode) return;
    const { table, row } = findActiveTableContext();
    if (!table || !row) return;
    if (table.rows.length <= 1) {
      table.remove();
    } else {
      row.remove();
    }
    emitChange();
  };

  const handleAddColumn = () => {
    if (htmlMode) return;
    const { table } = findActiveTableContext();
    if (!table) return;
    const allRows = Array.from(table.rows);
    for (const r of allRows) {
      const isHeader = r.parentElement?.tagName === "THEAD";
      const cell = document.createElement(isHeader ? "th" : "td");
      cell.setAttribute(
        "style",
        isHeader
          ? "border:1px solid #d1d5db;padding:8px;text-align:left;"
          : "border:1px solid #d1d5db;padding:8px;",
      );
      cell.innerHTML = isHeader ? `Columna ${r.cells.length + 1}` : "&nbsp;";
      r.appendChild(cell);
    }
    emitChange();
  };

  const handleRemoveColumn = () => {
    if (htmlMode) return;
    const { table, cellIndex } = findActiveTableContext();
    if (!table) return;
    const allRows = Array.from(table.rows);
    const maxCols = allRows[0]?.cells.length ?? 0;
    if (maxCols <= 1) {
      table.remove();
      emitChange();
      return;
    }
    const idxToRemove = cellIndex >= 0 ? cellIndex : maxCols - 1;
    for (const r of allRows) {
      if (r.cells[idxToRemove]) {
        r.deleteCell(idxToRemove);
      }
    }
    emitChange();
  };

  const handleInsertVariable = (token: string) => {
    if (htmlMode) {
      onChange(`${value}${token}`);
      return;
    }
    if (!editorRef.current) return;
    editorRef.current.focus();
    const inserted = document.execCommand("insertText", false, token);
    if (!inserted) {
      editorRef.current.innerHTML += token;
    }
    emitChange();
  };

  const hasTable = value.toLowerCase().includes("<table");

  return (
    <div className="rounded-md border border-input bg-background">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5 bg-muted/40">
        {!htmlMode ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Negrita"
              aria-label="Negrita"
              onClick={() => applyFormat("bold")}
            >
              <Bold className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Cursiva"
              aria-label="Cursiva"
              onClick={() => applyFormat("italic")}
            >
              <Italic className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Subrayado"
              aria-label="Subrayado"
              onClick={() => applyFormat("underline")}
            >
              <Underline className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Lista con viñetas"
              aria-label="Lista con viñetas"
              onClick={() => applyFormat("insertUnorderedList")}
            >
              <List className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Lista numerada"
              aria-label="Lista numerada"
              onClick={() => applyFormat("insertOrderedList")}
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title="Insertar enlace"
              aria-label="Insertar enlace"
              onClick={handleInsertLink}
            >
              <LinkIcon className="h-3.5 w-3.5" />
            </Button>
          </>
        ) : null}

        <Button
          type="button"
          variant={showTableBuilder ? "secondary" : "ghost"}
          size="sm"
          className="h-7 px-2 text-xs gap-1"
          title="Insertar tabla"
          onClick={() => setShowTableBuilder((v) => !v)}
        >
          <TableIcon className="h-3.5 w-3.5" />
          Tabla
        </Button>

        {!htmlMode && hasTable ? (
          <div className="flex items-center gap-0.5 pl-1 ml-1 border-l border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[11px] gap-0.5"
              title="Agregar fila a la tabla"
              onClick={handleAddRow}
            >
              <Plus className="h-3 w-3" />
              <Rows3 className="h-3 w-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[11px] gap-0.5"
              title="Quitar fila de la tabla"
              onClick={handleRemoveRow}
            >
              <Minus className="h-3 w-3" />
              <Rows3 className="h-3 w-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[11px] gap-0.5"
              title="Agregar columna a la tabla"
              onClick={handleAddColumn}
            >
              <Plus className="h-3 w-3" />
              <Columns3 className="h-3 w-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[11px] gap-0.5"
              title="Quitar columna de la tabla"
              onClick={handleRemoveColumn}
            >
              <Minus className="h-3 w-3" />
              <Columns3 className="h-3 w-3" />
            </Button>
          </div>
        ) : null}

        {allowHtmlToggle ? (
          <Button
            type="button"
            variant={htmlMode ? "secondary" : "ghost"}
            size="sm"
            className="h-7 px-2 text-xs gap-1 ml-auto"
            onClick={() => setHtmlMode((v) => !v)}
          >
            <Code className="h-3.5 w-3.5" />
            {htmlMode ? "Editor visual" : "HTML"}
          </Button>
        ) : null}
      </div>

      {showTableBuilder ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-2.5 py-2 text-xs">
          <span className="font-medium">Nueva tabla:</span>
          <label className="flex items-center gap-1">
            Filas
            <Input
              type="number"
              min={1}
              max={10}
              value={tableRows}
              onChange={(e) =>
                setTableRows(
                  Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                )
              }
              className="h-7 w-14 text-xs"
            />
          </label>
          <label className="flex items-center gap-1">
            Columnas
            <Input
              type="number"
              min={1}
              max={8}
              value={tableCols}
              onChange={(e) =>
                setTableCols(
                  Math.max(1, Math.min(8, Number(e.target.value) || 1)),
                )
              }
              className="h-7 w-14 text-xs"
            />
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={tableHeader}
              onChange={(e) => setTableHeader(e.target.checked)}
            />
            Encabezado
          </label>
          <Button
            type="button"
            size="sm"
            className="h-7 text-xs"
            onClick={handleInsertTable}
          >
            Insertar tabla
          </Button>
        </div>
      ) : null}

      {showVariables ? (
        <div className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/10 px-2 py-1.5">
          <span className="text-[11px] text-muted-foreground mr-1">
            Variables:
          </span>
          {TEMPLATE_VARIABLES.map((v) => (
            <button
              key={v.token}
              type="button"
              onClick={() => handleInsertVariable(v.token)}
              className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] hover:bg-muted transition-colors cursor-pointer"
              title={`Insertar ${v.token}`}
            >
              {v.label}
            </button>
          ))}
        </div>
      ) : null}

      {htmlMode ? (
        <Textarea
          rows={8}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            lastHtmlRef.current = e.target.value;
            onChange(e.target.value);
          }}
          className="border-0 rounded-none font-mono text-xs focus-visible:ring-0"
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          aria-label={placeholder || "Editor de correo"}
          onInput={emitChange}
          className={`${minHeightClass} overflow-y-auto px-3 py-2 text-sm focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:underline [&_a]:text-primary [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1.5`}
        />
      )}
    </div>
  );
};
