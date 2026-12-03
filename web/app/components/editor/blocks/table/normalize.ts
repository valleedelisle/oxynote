import {
	combineTransactionSteps,
	type Editor,
	getChangedRanges,
} from "@tiptap/core"
import { isChangeOrigin } from "@tiptap/extension-collaboration"
import type { Node as PMNode, NodeType } from "@tiptap/pm/model"
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state"

const tableShapeKey = new PluginKey("tableShape")

// tableShape keeps every table a local edit touches in the shape a Markdown
// table has: the first row holds the header cells and no other row does, no
// cell spans more than one row or column, and every cell takes the
// alignment of the header cell at the top of its column. A remote edit is
// left alone, since the client that made it fixes its tables.
export function tableShape(editor: Editor): Plugin {
	return new Plugin({
		key: tableShapeKey,
		appendTransaction(transactions, oldState, newState) {
			if (
				!editor.isEditable ||
				!transactions.some((tr) => tr.docChanged) ||
				transactions.some((tr) => isChangeOrigin(tr))
			) {
				return null
			}

			const transform = combineTransactionSteps(oldState.doc, [...transactions])
			const tables = new Map<number, PMNode>()

			for (const { newRange } of getChangedRanges(transform)) {
				newState.doc.nodesBetween(newRange.from, newRange.to, (node, pos) => {
					if (node.type.spec.tableRole === "table") {
						tables.set(pos, node)

						return false
					}

					return !node.isTextblock
				})
			}

			// a new type or new attributes keep a cell's size, so every position
			// stays valid while the transaction grows
			const tr = newState.tr

			for (const [pos, table] of tables) {
				normalizeTable(tr, table, pos)
			}

			return tr.docChanged ? tr : null
		},
	})
}

// normalizeTable rewrites the cells of one table that are out of shape.
function normalizeTable(tr: Transaction, table: PMNode, tablePos: number) {
	const types = cellTypes(table)
	if (!types) {
		return
	}

	const alignments: unknown[] = []

	table.forEach((row, rowOffset, rowIndex) => {
		row.forEach((cell, cellOffset, column) => {
			if (rowIndex === 0) {
				alignments[column] = cell.attrs.align ?? null
			}

			const type = rowIndex === 0 ? types.header : types.cell
			const align = alignments[column] ?? null

			if (
				cell.type === type &&
				cell.attrs.colspan === 1 &&
				cell.attrs.rowspan === 1 &&
				(cell.attrs.align ?? null) === align
			) {
				return
			}

			tr.setNodeMarkup(tablePos + 1 + rowOffset + 1 + cellOffset, type, {
				...cell.attrs,
				colspan: 1,
				rowspan: 1,
				align,
			})
		})
	})
}

// cellTypes finds the header and body cell types of the table's schema by
// their table roles.
function cellTypes(table: PMNode): { header: NodeType; cell: NodeType } | null {
	const types = Object.values(table.type.schema.nodes)
	const header = types.find((t) => t.spec.tableRole === "header_cell")
	const cell = types.find((t) => t.spec.tableRole === "cell")

	return header && cell ? { header, cell } : null
}
