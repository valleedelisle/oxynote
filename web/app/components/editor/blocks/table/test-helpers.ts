import type { JSONContent } from "@tiptap/core"
import { Editor, Node as TiptapNode } from "@tiptap/core"
import Document from "@tiptap/extension-document"
import { BulletList, ListItem } from "@tiptap/extension-list"
import Paragraph from "@tiptap/extension-paragraph"
import Text from "@tiptap/extension-text"
import type { Node as PMNode } from "@tiptap/pm/model"
import { TableBlock, TableCellBlock, TableHeaderBlock, TableRowBlock } from "."

// a code block in its barest form, to paste into
const CodeStub = TiptapNode.create({
	name: "codeBlock",
	group: "block",
	content: "text*",
	code: true,
})

// makeTableEditor returns an editor that knows tables, lists and code. It
// is never mounted, so it applies transactions without its plugins.
export function makeTableEditor(content: JSONContent[]): Editor {
	return new Editor({
		extensions: [
			Document,
			Paragraph,
			Text,
			BulletList,
			ListItem,
			CodeStub,
			TableBlock,
			TableRowBlock,
			TableHeaderBlock,
			TableCellBlock,
		],
		content: { type: "doc", content },
	})
}

export function paragraph(text: string): JSONContent {
	return text
		? { type: "paragraph", content: [{ type: "text", text }] }
		: { type: "paragraph" }
}

export function cell(
	type: string,
	text: string,
	attrs: Record<string, unknown> = {},
): JSONContent {
	return { type, attrs, content: [paragraph(text)] }
}

export function row(type: string, texts: string[]): JSONContent {
	return { type: "tableRow", content: texts.map((text) => cell(type, text)) }
}

export function table(rows: JSONContent[]): JSONContent {
	return { type: "table", content: rows }
}

// reads a table as rows of "th:text" or "td:text"
export function shape(tableNode: PMNode | null | undefined): string[][] {
	const rows: string[][] = []

	tableNode?.forEach((r) => {
		const cells: string[] = []

		r.forEach((c) => {
			cells.push(
				`${c.type.name === "tableHeader" ? "th" : "td"}:${c.textContent}`,
			)
		})
		rows.push(cells)
	})

	return rows
}

// lists one attribute of every cell of a table, row by row
export function cellAttrs(
	tableNode: PMNode | null | undefined,
	name: string,
): unknown[] {
	const values: unknown[] = []

	tableNode?.forEach((r) => {
		r.forEach((c) => {
			values.push(c.attrs[name])
		})
	})

	return values
}

// the position just inside the paragraph of the cell at row and column of
// the table at tablePos
export function cellTextPos(
	doc: PMNode,
	tablePos: number,
	rowIndex: number,
	column: number,
): number {
	let pos = tablePos + 1
	const tableNode = doc.nodeAt(tablePos)

	for (let r = 0; r < rowIndex; r++) {
		pos += tableNode?.child(r).nodeSize ?? 0
	}

	pos += 1
	const rowNode = tableNode?.child(rowIndex)

	for (let c = 0; c < column; c++) {
		pos += rowNode?.child(c).nodeSize ?? 0
	}

	return pos + 2
}
