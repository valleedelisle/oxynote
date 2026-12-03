import type { Editor, Range } from "@tiptap/core"
import Paragraph from "@tiptap/extension-paragraph"
import {
	createTable,
	Table,
	TableCell as BaseTableCell,
	TableHeader as BaseTableHeader,
	TableRow,
} from "@tiptap/extension-table"
import {
	DOMParser,
	Fragment,
	type Node as PMNode,
	type NodeType,
	type Schema,
} from "@tiptap/pm/model"
import {
	type EditorState,
	Plugin,
	PluginKey,
	TextSelection,
} from "@tiptap/pm/state"
import {
	cellAround,
	isInTable,
	selectedRect,
	TableMap,
	tableNodeTypes,
} from "@tiptap/pm/tables"
import {
	extractHocuspocusProviderFromEditor,
	isRangeBeingEditedByOther,
} from "../../collaboration"
import {
	parseMarkdownTable,
	parseTypedHeaderRow,
	type MarkdownTable,
	type TableAlignment,
} from "./markdown"
import { tableShape } from "./normalize"

export type { TableAlignment } from "./markdown"

// where the cursor sits in a table: the row and column of its cell, the
// table's size, and the positions of the table and that cell
export interface TableCursor {
	row: number
	column: number
	rows: number
	columns: number
	tablePos: number
	cellPos: number
	align: TableAlignment
}

const markdownTablePasteKey = new PluginKey("markdownTablePaste")

// a new table from the slash menu: a header row and two body rows, three
// columns wide
const NEW_TABLE_ROWS = 3
const NEW_TABLE_COLUMNS = 3

export const TableBlock = Table.extend({
	addKeyboardShortcuts() {
		return {
			...this.parent?.(),
			Enter: ({ editor }) =>
				convertHeaderRow(editor) || moveToCellBelow(editor),
		}
	},
	addProseMirrorPlugins() {
		return [
			...(this.parent?.() ?? []),
			tableShape(this.editor),
			markdownTablePaste(),
		]
	},
})

export const TableRowBlock = TableRow

// a cell holds one paragraph, as a Markdown table cell holds one line of
// inline text. A pasted cell that holds several blocks or line breaks
// reads into that one paragraph, so its text stays in the cell instead
// of spilling into new cells.
export const TableHeaderBlock = BaseTableHeader.extend({
	content: Paragraph.name,
	parseHTML() {
		return [{ tag: "th", getContent: cellContent }]
	},
})

export const TableCellBlock = BaseTableCell.extend({
	content: Paragraph.name,
	parseHTML() {
		return [{ tag: "td", getContent: cellContent }]
	},
})

// insertTable replaces the paragraph the slash command was typed in with
// a new table and puts the cursor in its first header cell
export function insertTable(editor: Editor, range: Range) {
	const { state, view } = editor
	const $pos = state.doc.resolve(range.from)
	const start = $pos.before()
	const end = $pos.after()

	// block if another user is editing in this range
	const provider = extractHocuspocusProviderFromEditor(editor)
	if (isRangeBeingEditedByOther(provider, state.doc, start, end)) {
		return
	}

	const tr = state.tr.delete(start, end)
	tr.insert(
		start,
		createTable(state.schema, NEW_TABLE_ROWS, NEW_TABLE_COLUMNS, true),
	)
	tr.setSelection(TextSelection.near(tr.doc.resolve(start + 3)))

	view.dispatch(tr)
}

// tableCursor finds the cell the cursor sits in, or null outside a table
export function tableCursor(state: EditorState): TableCursor | null {
	const $cell = cellAround(state.selection.$head)
	if (!$cell) {
		return null
	}

	const table = $cell.node(-1)
	const tableStart = $cell.start(-1)
	const map = TableMap.get(table)
	const rect = map.findCell($cell.pos - tableStart)

	return {
		row: rect.top,
		column: rect.left,
		rows: map.height,
		columns: map.width,
		tablePos: tableStart - 1,
		cellPos: $cell.pos,
		align: alignmentOf(table.child(0).maybeChild(rect.left)),
	}
}

// cellPosition returns the position of the cell at the row and column of
// the table at tablePos, or null when the table has no such cell
export function cellPosition(
	state: EditorState,
	tablePos: number,
	row: number,
	column: number,
): number | null {
	const table = state.doc.nodeAt(tablePos)
	if (table?.type.spec.tableRole !== "table") {
		return null
	}

	const map = TableMap.get(table)
	const offset =
		row < map.height && column < map.width
			? map.map[row * map.width + column]
			: undefined

	return offset === undefined ? null : tablePos + 1 + offset
}

// setColumnAlign gives every cell of the columns the selection covers the
// alignment, header cells included
export function setColumnAlign(editor: Editor, align: TableAlignment): boolean {
	const { state, view } = editor
	if (!isInTable(state)) {
		return false
	}

	const { map, tableStart, left, right } = selectedRect(state)
	const tr = state.tr

	for (let column = left; column < right; column++) {
		for (let row = 0; row < map.height; row++) {
			const offset = map.map[row * map.width + column]
			const cell =
				offset === undefined ? null : state.doc.nodeAt(tableStart + offset)

			if (offset !== undefined && cell && cell.attrs.align !== align) {
				tr.setNodeMarkup(tableStart + offset, undefined, {
					...cell.attrs,
					align,
				})
			}
		}
	}

	view.dispatch(tr)

	return true
}

// tableNode builds a table from Markdown cells. Cell text goes in as it is,
// and a paste turns its inline Markdown into marks through the paste rules
// every mark already runs.
export function tableNode(schema: Schema, table: MarkdownTable): PMNode {
	const types = tableNodeTypes(schema)

	function row(cells: string[], type: NodeType): PMNode {
		return types.row.create(
			null,
			cells.map((text, column) =>
				type.create(
					{ align: table.alignments[column] ?? null },
					schema.node(
						Paragraph.name,
						null,
						text ? schema.text(text) : undefined,
					),
				),
			),
		)
	}

	return types.table.create(null, [
		row(table.header, types.header_cell),
		...table.rows.map((cells) => row(cells, types.cell)),
	])
}

// convertHeaderRow turns a paragraph typed as a Markdown header row, such
// as "| Name | Port |", into a table with that header row and an empty
// body row, when Enter is pressed at its end in a place that takes a table
function convertHeaderRow(editor: Editor): boolean {
	const { state, view } = editor
	const { selection } = state
	const { $from } = selection

	if (
		!selection.empty ||
		$from.depth < 1 ||
		$from.parent.type.name !== Paragraph.name ||
		$from.parentOffset !== $from.parent.content.size
	) {
		return false
	}

	const header = parseTypedHeaderRow($from.parent.textContent)
	const types = tableNodeTypes(state.schema)

	if (
		!header ||
		!$from
			.node(-1)
			.canReplaceWith($from.index(-1), $from.indexAfter(-1), types.table)
	) {
		return false
	}

	const start = $from.before()
	const end = $from.after()

	const provider = extractHocuspocusProviderFromEditor(editor)
	if (isRangeBeingEditedByOther(provider, state.doc, start, end)) {
		return false
	}

	const table = tableNode(state.schema, {
		header,
		alignments: header.map(() => null),
		rows: [header.map(() => "")],
	})
	const tr = state.tr.replaceWith(start, end, table)

	// past the table's opening, the header row, then the body row, cell and
	// paragraph openings
	tr.setSelection(
		TextSelection.near(tr.doc.resolve(start + 1 + table.child(0).nodeSize + 3)),
	)
	view.dispatch(tr.scrollIntoView())

	return true
}

// moveToCellBelow puts the cursor at the end of the cell below the one it
// is in, adding a row when it is in the last one, so Enter moves down a
// column. A cell holds one line, so Enter does nothing else in a table.
function moveToCellBelow(editor: Editor): boolean {
	const cursor = tableCursor(editor.state)
	if (!cursor) {
		return false
	}

	const { row, column, rows, tablePos } = cursor

	editor
		.chain()
		.command(({ commands }) => row + 1 < rows || commands.addRowAfter())
		.command(({ tr }) => {
			const table = tr.doc.nodeAt(tablePos)
			const map = table ? TableMap.get(table) : null
			const offset = map?.map[(row + 1) * map.width + column]
			const cell =
				offset === undefined ? null : tr.doc.nodeAt(tablePos + 1 + offset)

			if (offset === undefined || !cell) {
				return false
			}

			const end = tablePos + 1 + offset + cell.nodeSize - 1
			tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1))

			return true
		})
		.scrollIntoView()
		.run()

	return true
}

// markdownTablePaste turns pasted plain text that holds one Markdown table
// into a table. HTML that holds a table of its own is left to the schema,
// and so is a paste into code or into another table.
function markdownTablePaste(): Plugin {
	return new Plugin({
		key: markdownTablePasteKey,
		props: {
			handlePaste(view, event) {
				const text = event.clipboardData?.getData("text/plain") ?? ""
				const html = event.clipboardData?.getData("text/html") ?? ""
				const { state } = view

				if (
					/<table[\s>]/i.test(html) ||
					state.selection.$from.parent.type.spec.code ||
					isInTable(state)
				) {
					return false
				}

				const table = parseMarkdownTable(text)
				if (!table) {
					return false
				}

				view.dispatch(
					state.tr
						.replaceSelectionWith(tableNode(state.schema, table))
						.setMeta("paste", true)
						.setMeta("uiEvent", "paste")
						.scrollIntoView(),
				)

				return true
			},
		},
	})
}

// cellContent reads a pasted cell into the one paragraph it holds. Blocks
// and line breaks inside it, such as the paragraphs a spreadsheet writes,
// become spaces between their texts.
function cellContent(node: globalThis.Node, schema: Schema): Fragment {
	const cell = node.cloneNode(true)

	if (cell instanceof HTMLElement) {
		cell.querySelectorAll("br").forEach((br) => {
			br.replaceWith(" ")
		})
		cell.querySelectorAll("p, div, li").forEach((block) => {
			block.after(" ")
		})
	}

	return Fragment.from(
		DOMParser.fromSchema(schema).parse(cell, {
			topNode: schema.node(Paragraph.name),
		}),
	)
}

// alignmentOf reads a cell's alignment
function alignmentOf(cell: PMNode | null | undefined): TableAlignment {
	const align: unknown = cell?.attrs.align

	return align === "left" || align === "center" || align === "right"
		? align
		: null
}
