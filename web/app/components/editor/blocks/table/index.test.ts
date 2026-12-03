import type { Editor } from "@tiptap/core"
import type { Plugin } from "@tiptap/pm/state"
import { describe, it, vi } from "vitest"
import {
	cellPosition,
	insertTable,
	setColumnAlign,
	TableBlock,
	tableCursor,
	tableNode,
} from "."
import { nodeKeyboardShortcut } from "../../test-helpers"
import { findPluginByKey } from "../../tiptap-utils/test-helpers"
import {
	cell,
	cellAttrs,
	cellTextPos,
	makeTableEditor,
	paragraph,
	row,
	shape,
	table,
} from "./test-helpers"

describe("TableBlock", () => {
	describe("Enter", () => {
		it("turns a typed Markdown header row into a table with an empty body row", ({
			expect,
		}) => {
			const editor = makeTableEditor([paragraph("| Name | Port |")])
			editor.commands.setTextSelection(16)

			const handled = pressEnter(editor)

			expect(handled).toBe(true)
			expect(shape(editor.state.doc.firstChild)).toEqual([
				["th:Name", "th:Port"],
				["td:", "td:"],
			])
			expect(editor.state.selection.from).toBe(
				cellTextPos(editor.state.doc, 0, 1, 0),
			)
		})

		it("leaves a header row typed in a list entry to the list", ({
			expect,
		}) => {
			const editor = makeTableEditor([
				{
					type: "bulletList",
					content: [{ type: "listItem", content: [paragraph("| a |")] }],
				},
			])
			editor.commands.setTextSelection(8)

			const handled = pressEnter(editor)

			expect(handled).toBe(false)
			expect(editor.state.doc.firstChild?.type.name).toBe("bulletList")
		})

		it.for([
			{ name: "a line that is not a header row", input: "plain text", at: 11 },
			{
				name: "a header row the cursor is not at the end of",
				input: "| a |",
				at: 3,
			},
		])("leaves $name to the paragraph", ({ input, at }, { expect }) => {
			const editor = makeTableEditor([paragraph(input)])
			editor.commands.setTextSelection(at)

			const handled = pressEnter(editor)

			expect(handled).toBe(false)
			expect(editor.state.doc.firstChild?.type.name).toBe("paragraph")
		})

		it("moves the cursor to the end of the cell below", ({ expect }) => {
			const editor = makeTableEditor([
				table([row("tableHeader", ["a", "b"]), row("tableCell", ["1", "22"])]),
			])
			editor.commands.setTextSelection(cellTextPos(editor.state.doc, 0, 0, 1))

			const handled = pressEnter(editor)

			expect(handled).toBe(true)
			expect(editor.state.selection.from).toBe(
				cellTextPos(editor.state.doc, 0, 1, 1) + 2,
			)
			expect(shape(editor.state.doc.firstChild)).toHaveLength(2)
		})

		it("adds a row when the cursor is in the last row", ({ expect }) => {
			const editor = makeTableEditor([
				table([row("tableHeader", ["a", "b"]), row("tableCell", ["1", "2"])]),
			])
			editor.commands.setTextSelection(cellTextPos(editor.state.doc, 0, 1, 1))

			const handled = pressEnter(editor)

			expect(handled).toBe(true)
			expect(shape(editor.state.doc.firstChild)).toEqual([
				["th:a", "th:b"],
				["td:1", "td:2"],
				["td:", "td:"],
			])
			expect(editor.state.selection.from).toBe(
				cellTextPos(editor.state.doc, 0, 2, 1),
			)
		})
	})
})

describe("insertTable", () => {
	it("replaces the slash command's paragraph with a three by three table", ({
		expect,
	}) => {
		const editor = makeTableEditor([paragraph("first"), paragraph("/table")])

		insertTable(editor, { from: 8, to: 14 })

		expect(editor.state.doc.firstChild?.textContent).toBe("first")
		expect(shape(editor.state.doc.child(1))).toEqual([
			["th:", "th:", "th:"],
			["td:", "td:", "td:"],
			["td:", "td:", "td:"],
		])
		expect(editor.state.selection.from).toBe(
			cellTextPos(editor.state.doc, 7, 0, 0),
		)
	})
})

describe("tableCursor", () => {
	it("returns null outside a table", ({ expect }) => {
		const editor = makeTableEditor([paragraph("x")])

		expect(tableCursor(editor.state)).toBeNull()
	})

	it("finds the cell holding the cursor and its column's alignment", ({
		expect,
	}) => {
		const editor = makeTableEditor([
			paragraph("x"),
			table([
				{
					type: "tableRow",
					content: [
						cell("tableHeader", "a"),
						cell("tableHeader", "b", { align: "right" }),
					],
				},
				row("tableCell", ["1", "2"]),
			]),
		])
		const textPos = cellTextPos(editor.state.doc, 3, 1, 1)
		editor.commands.setTextSelection(textPos)

		expect(tableCursor(editor.state)).toEqual({
			row: 1,
			column: 1,
			rows: 2,
			columns: 2,
			tablePos: 3,
			cellPos: textPos - 2,
			align: "right",
		})
	})
})

describe("cellPosition", () => {
	it("returns the position of the cell at a row and column", ({ expect }) => {
		const editor = makeTableEditor([
			table([row("tableHeader", ["a", "b"]), row("tableCell", ["1", "2"])]),
		])

		expect(cellPosition(editor.state, 0, 1, 1)).toBe(
			cellTextPos(editor.state.doc, 0, 1, 1) - 2,
		)
	})

	it.for([
		{ name: "a row the table lacks", input: { at: 0, row: 2, column: 0 } },
		{ name: "a column the table lacks", input: { at: 0, row: 0, column: 2 } },
		{
			name: "a position that holds no table",
			input: { at: 2, row: 0, column: 0 },
		},
	])("returns null for $name", ({ input }, { expect }) => {
		const editor = makeTableEditor([
			table([row("tableHeader", ["a", "b"]), row("tableCell", ["1", "2"])]),
		])

		expect(
			cellPosition(editor.state, input.at, input.row, input.column),
		).toBeNull()
	})
})

describe("setColumnAlign", () => {
	it("aligns every cell of the cursor's column, its header included", ({
		expect,
	}) => {
		const editor = makeTableEditor([
			table([row("tableHeader", ["a", "b"]), row("tableCell", ["1", "2"])]),
		])
		editor.commands.setTextSelection(cellTextPos(editor.state.doc, 0, 1, 0))

		const aligned = setColumnAlign(editor, "center")

		expect(aligned).toBe(true)
		expect(cellAttrs(editor.state.doc.firstChild, "align")).toEqual([
			"center",
			null,
			"center",
			null,
		])
	})

	it("returns false outside a table", ({ expect }) => {
		const editor = makeTableEditor([paragraph("x")])
		const dispatch = vi.spyOn(editor.view, "dispatch")

		const aligned = setColumnAlign(editor, "right")

		expect(aligned).toBe(false)
		expect(dispatch).toHaveBeenCalledTimes(0)
	})
})

describe("tableNode", () => {
	it("builds the header row and body rows with their column alignments", ({
		expect,
	}) => {
		const editor = makeTableEditor([paragraph("x")])

		const node = tableNode(editor.schema, {
			header: ["Exporter", "Port"],
			alignments: [null, "right"],
			rows: [["node", "9100"]],
		})

		expect(shape(node)).toEqual([
			["th:Exporter", "th:Port"],
			["td:node", "td:9100"],
		])
		expect(cellAttrs(node, "align")).toEqual([null, "right", null, "right"])
	})
})

describe("markdownTablePaste", () => {
	it("turns pasted Markdown table text into a table", ({ expect }) => {
		const editor = makeTableEditor([paragraph("")])

		const handled = paste(editor, "| a | b |\n| --- | ---: |\n| 1 | 2 |")

		expect(handled).toBe(true)
		expect(shape(editor.state.doc.firstChild)).toEqual([
			["th:a", "th:b"],
			["td:1", "td:2"],
		])
		expect(cellAttrs(editor.state.doc.firstChild, "align")).toEqual([
			null,
			"right",
			null,
			"right",
		])
	})

	it.for([
		{
			name: "a paste whose HTML holds a table of its own",
			input: {
				html: "<table><tr><td>a</td></tr></table>",
				content: paragraph(""),
			},
		},
		{
			name: "a paste into a table",
			input: { html: "", content: table([row("tableHeader", ["a"])]) },
		},
		{
			name: "a paste into code",
			input: { html: "", content: { type: "codeBlock" } },
		},
	])("leaves $name to the editor", ({ input }, { expect }) => {
		const editor = makeTableEditor([input.content])
		editor.commands.setTextSelection(input.content.type === "table" ? 4 : 1)
		const before = editor.state.doc

		const handled = paste(editor, "| a |\n| - |", input.html)

		expect(handled).toBe(false)
		expect(editor.state.doc.eq(before)).toBe(true)
	})

	it("leaves text that is not a table to the editor", ({ expect }) => {
		const editor = makeTableEditor([paragraph("")])

		const handled = paste(editor, "just | some text")

		expect(handled).toBe(false)
		expect(editor.state.doc.firstChild?.type.name).toBe("paragraph")
	})
})

function pressEnter(editor: Editor): boolean {
	return nodeKeyboardShortcut(
		TableBlock,
		editor,
		"Enter",
		editor.schema,
	)({
		editor,
	})
}

// paste hands text, and HTML when given, to the plugin the way a browser
// paste event carries them
function paste(editor: Editor, text: string, html = ""): boolean {
	const plugin: Plugin = findPluginByKey(editor, "markdownTablePaste")
	const event = {
		clipboardData: {
			getData: (type: string) => (type === "text/html" ? html : text),
		},
	} as unknown as ClipboardEvent

	return Boolean(
		plugin.props.handlePaste?.call(
			plugin,
			editor.view,
			event,
			editor.state.selection.content(),
		),
	)
}
