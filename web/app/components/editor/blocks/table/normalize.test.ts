import type { JSONContent } from "@tiptap/core"
import type { Node as PMNode } from "@tiptap/pm/model"
import { EditorState } from "@tiptap/pm/state"
import { ySyncPluginKey } from "@tiptap/y-tiptap"
import { describe, it } from "vitest"
import {
	cell,
	cellAttrs,
	makeTableEditor,
	paragraph,
	row,
	shape,
	table,
} from "./test-helpers"

describe("tableShape", () => {
	it("turns the first row's cells into header cells", ({ expect }) => {
		const doc = setTable(makeState(), table([row("tableCell", ["a", "b"])]))

		expect(shape(doc.firstChild)).toEqual([["th:a", "th:b"]])
	})

	it("turns header cells below the first row into body cells", ({ expect }) => {
		const doc = setTable(
			makeState(),
			table([row("tableHeader", ["a"]), row("tableHeader", ["1"])]),
		)

		expect(shape(doc.firstChild)).toEqual([["th:a"], ["td:1"]])
	})

	it("splits a cell that spans columns and pads its row", ({ expect }) => {
		const doc = setTable(
			makeState(),
			table([
				row("tableHeader", ["a", "b"]),
				{
					type: "tableRow",
					content: [cell("tableCell", "1", { colspan: 2 })],
				},
			]),
		)

		expect(shape(doc.firstChild)).toEqual([
			["th:a", "th:b"],
			["td:1", "td:"],
		])
		expect(cellAttrs(doc.firstChild, "colspan")).toEqual([1, 1, 1, 1])
	})

	it("gives each body cell the alignment of its header cell", ({ expect }) => {
		const doc = setTable(
			makeState(),
			table([
				{
					type: "tableRow",
					content: [
						cell("tableHeader", "a", { align: "right" }),
						cell("tableHeader", "b"),
					],
				},
				{
					type: "tableRow",
					content: [
						cell("tableCell", "1"),
						cell("tableCell", "2", { align: "center" }),
					],
				},
			]),
		)

		expect(cellAttrs(doc.firstChild, "align")).toEqual([
			"right",
			null,
			"right",
			null,
		])
	})

	it("leaves a table that only a remote edit touched", ({ expect }) => {
		const state = makeState()
		const tr = replaceAll(state, table([row("tableCell", ["a"])]))

		const doc = state.apply(
			tr.setMeta(ySyncPluginKey, { isChangeOrigin: true }),
		).doc

		expect(shape(doc.firstChild)).toEqual([["td:a"]])
	})

	it("leaves tables alone while the editor is read-only", ({ expect }) => {
		const state = makeState(false)

		const doc = setTable(state, table([row("tableCell", ["a"])]))

		expect(shape(doc.firstChild)).toEqual([["td:a"]])
	})

	it("leaves a table the edit did not touch", ({ expect }) => {
		const initial = makeState()
		const remote = initial.apply(
			initial.tr
				.insert(
					0,
					initial.schema.nodeFromJSON(table([row("tableCell", ["a"])])),
				)
				.setMeta(ySyncPluginKey, { isChangeOrigin: true }),
		)

		const doc = remote.apply(
			remote.tr.insertText("y", remote.doc.content.size - 1),
		).doc

		expect(shape(doc.firstChild)).toEqual([["td:a"]])
		expect(doc.lastChild?.textContent).toBe("xy")
	})
})

// makeState returns a state that carries the table extensions' plugins.
// An editor that is never mounted applies transactions without them.
function makeState(editable = true): EditorState {
	const editor = makeTableEditor([paragraph("x")])
	editor.setEditable(editable)

	return EditorState.create({
		doc: editor.state.doc,
		plugins: editor.extensionManager.plugins,
	})
}

function replaceAll(state: EditorState, content: JSONContent) {
	return state.tr.replaceWith(
		0,
		state.doc.content.size,
		state.schema.nodeFromJSON(content),
	)
}

// setTable replaces the document with the table through a local edit and
// returns the document every plugin left
function setTable(state: EditorState, content: JSONContent): PMNode {
	return state.apply(replaceAll(state, content)).doc
}
