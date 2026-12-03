import { describe, it } from "vitest"
import { parseMarkdownTable, parseTypedHeaderRow } from "./markdown"

describe("parseMarkdownTable", () => {
	it("splits a table into its header, alignments and rows", ({ expect }) => {
		expect(
			parseMarkdownTable(
				[
					"| Exporter | Port | Path | Notes |",
					"| :--- | ---: | :---: | --- |",
					"| node_exporter | 9100 | /metrics | Host **CPU** |",
					"| blackbox | 9115 | /probe | |",
				].join("\n"),
			),
		).toEqual({
			header: ["Exporter", "Port", "Path", "Notes"],
			alignments: ["left", "right", "center", null],
			rows: [
				["node_exporter", "9100", "/metrics", "Host **CPU**"],
				["blackbox", "9115", "/probe", ""],
			],
		})
	})

	it.for([
		{
			name: "rows without pipes at either end",
			input: "Name | Port\n--- | ---\nweb | 80",
			expected: { header: ["Name", "Port"], rows: [["web", "80"]] },
		},
		{
			name: "Windows line endings and blank lines around the table",
			input: "\n| Name | Port |\r\n| - | - |\r\n| web | 80 |\r\n\n",
			expected: { header: ["Name", "Port"], rows: [["web", "80"]] },
		},
		{
			name: "a header without body rows",
			input: "| Name | Port |\n| --- | --- |",
			expected: { header: ["Name", "Port"], rows: [] },
		},
		{
			name: "a short body row, padded with empty cells",
			input: "| Name | Port |\n| --- | --- |\n| web |",
			expected: { header: ["Name", "Port"], rows: [["web", ""]] },
		},
		{
			name: "a long body row, cut to the header's width",
			input: "| Name | Port |\n| --- | --- |\n| web | 80 | extra |",
			expected: { header: ["Name", "Port"], rows: [["web", "80"]] },
		},
		{
			name: "an escaped pipe, kept as text",
			input: "| Flag | Meaning |\n| --- | --- |\n| a\\|b | either |",
			expected: { header: ["Flag", "Meaning"], rows: [["a|b", "either"]] },
		},
		{
			name: "a pipe inside a code span",
			input: "| Query | Use |\n| --- | --- |\n| `up|down` | state |",
			expected: { header: ["Query", "Use"], rows: [["`up|down`", "state"]] },
		},
		{
			name: "an escaped pipe inside a code span",
			input: "| Query | Use |\n| --- | --- |\n| `a\\|b` | state |",
			expected: { header: ["Query", "Use"], rows: [["`a|b`", "state"]] },
		},
		{
			name: "a code span closed only by a run of the same length",
			input: "| Code | Use |\n| --- | --- |\n| ``a ` | ``` b`` | x |",
			expected: {
				header: ["Code", "Use"],
				rows: [["``a ` | ``` b``", "x"]],
			},
		},
		{
			name: "a backtick that opens no code span",
			input: "| Code | Use |\n| --- | --- |\n| a ` b | c |",
			expected: { header: ["Code", "Use"], rows: [["a ` b", "c"]] },
		},
	])("reads $name", ({ input, expected }, { expect }) => {
		const table = parseMarkdownTable(input)

		expect(table?.header).toEqual(expected.header)
		expect(table?.rows).toEqual(expected.rows)
	})

	it.for([
		{ name: "a single line", input: "| Name | Port |" },
		{ name: "empty text", input: "" },
		{ name: "a header without a delimiter row", input: "| a | b |\n| c | d |" },
		{
			name: "a delimiter row narrower than the header",
			input: "| a | b |\n| --- |",
		},
		{
			name: "a body line without a pipe",
			input: "| a | b |\n| --- | --- |\nplain text",
		},
		{ name: "a setext heading", input: "Title\n---" },
		{ name: "a delimiter cell without a dash", input: "| a |\n| :: |" },
	])("returns null for $name", ({ input }, { expect }) => {
		expect(parseMarkdownTable(input)).toBeNull()
	})
})

describe("parseTypedHeaderRow", () => {
	it.for([
		{ name: "two cells", input: "| Name | Port |", expected: ["Name", "Port"] },
		{ name: "one cell", input: "|Name|", expected: ["Name"] },
		{
			name: "an empty cell beside a named one",
			input: "| Name | |",
			expected: ["Name", ""],
		},
		{
			name: "surrounding white space",
			input: "  | Name | Port |  ",
			expected: ["Name", "Port"],
		},
	])("splits $name", ({ input, expected }, { expect }) => {
		expect(parseTypedHeaderRow(input)).toEqual(expected)
	})

	it.for([
		{ name: "a line without a closing pipe", input: "| Name | Port" },
		{ name: "a line without an opening pipe", input: "Name | Port |" },
		{ name: "the Split Documentation shortcut", input: "||" },
		{ name: "only empty cells", input: "| | |" },
		{ name: "a single pipe", input: "|" },
		{ name: "a line ending in an escaped pipe", input: "| a \\|" },
	])("returns null for $name", ({ input }, { expect }) => {
		expect(parseTypedHeaderRow(input)).toBeNull()
	})
})
