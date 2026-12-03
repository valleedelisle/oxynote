import type { JSONContent } from "@tiptap/core"
import { Editor } from "@tiptap/core"
import Bold from "@tiptap/extension-bold"
import Document from "@tiptap/extension-document"
import Paragraph from "@tiptap/extension-paragraph"
import Text from "@tiptap/extension-text"
import { describe, it } from "vitest"
import { TableBlock, TableCellBlock, TableHeaderBlock, TableRowBlock } from "."
import { shape } from "./test-helpers"

describe("TableCellBlock", () => {
	it("reads a pasted cell's paragraphs and line breaks into one paragraph", ({
		expect,
	}) => {
		const editor = makeEditor(
			"<table><tr><th>Host</th><th>Notes</th></tr>" +
				"<tr><td>web</td><td><p>first</p><p>second<br>third</p></td></tr></table>",
		)

		expect(shape(editor.state.doc.firstChild)).toEqual([
			["th:Host", "th:Notes"],
			["td:web", "td:first second third"],
		])
		expect(cellParagraphs(editor.state.doc.toJSON() as JSONContent)).toEqual([
			1, 1, 1, 1,
		])
	})

	it("keeps the marks of a pasted cell's text", ({ expect }) => {
		const editor = makeEditor(
			"<table><tr><th><b>Port</b></th></tr><tr><td></td></tr></table>",
		)

		expect(
			editor.state.doc.firstChild?.firstChild?.firstChild?.firstChild?.firstChild?.marks.map(
				(m) => m.type.name,
			),
		).toEqual(["bold"])
		expect(shape(editor.state.doc.firstChild)).toEqual([["th:Port"], ["td:"]])
	})
})

function makeEditor(html: string): Editor {
	const element = document.createElement("div")
	document.body.appendChild(element)

	return new Editor({
		element,
		extensions: [
			Document,
			Paragraph,
			Text,
			Bold,
			TableBlock,
			TableRowBlock,
			TableHeaderBlock,
			TableCellBlock,
		],
		content: html,
	})
}

// counts the paragraphs of every cell of the document's first table
function cellParagraphs(doc: JSONContent): number[] {
	return (doc.content?.[0]?.content ?? []).flatMap((row) =>
		(row.content ?? []).map((cell) => cell.content?.length ?? 0),
	)
}
