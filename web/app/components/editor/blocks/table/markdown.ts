// a column's alignment, as a Markdown delimiter row writes it
export type TableAlignment = "left" | "center" | "right" | null

// a Markdown table split into cells. Cell text is still inline Markdown.
export interface MarkdownTable {
	header: string[]
	alignments: TableAlignment[]
	rows: string[][]
}

const DELIMITER_CELL = /^:?-+:?$/

// parseMarkdownTable reads text that holds one Markdown table and nothing
// else: a header row, a delimiter row, then any body rows. Body rows are
// padded or cut to the header's width, as GitHub renders them.
export function parseMarkdownTable(text: string): MarkdownTable | null {
	const [headerLine, delimiterLine, ...bodyLines] = text.trim().split(/\r?\n/)
	if (headerLine === undefined || delimiterLine === undefined) {
		return null
	}

	const header = parseTableRow(headerLine)
	const delimiter = parseTableRow(delimiterLine)
	if (!header || !delimiter) {
		return null
	}

	if (
		header.length !== delimiter.length ||
		!delimiter.every((cell) => DELIMITER_CELL.test(cell))
	) {
		return null
	}

	const rows: string[][] = []

	for (const line of bodyLines) {
		const cells = parseTableRow(line)
		if (!cells) {
			return null
		}

		rows.push(fitRow(cells, header.length))
	}

	return {
		header,
		alignments: delimiter.map(delimiterAlignment),
		rows,
	}
}

// parseTypedHeaderRow reads a line typed as the header row of a new table,
// such as "| Name | Port |". It needs a pipe at both ends and some text in
// a cell, so a line that only happens to hold pipes stays a paragraph.
export function parseTypedHeaderRow(text: string): string[] | null {
	const line = text.trim()
	if (!line.startsWith("|") || !line.endsWith("|") || line.endsWith("\\|")) {
		return null
	}

	const cells = parseTableRow(line)

	return cells?.some((cell) => cell !== "") ? cells : null
}

// parseTableRow splits one table row on its pipes. A pipe stays text when
// a backslash escapes it or a code span holds it. A row needs at least one
// pipe that splits it.
function parseTableRow(line: string): string[] | null {
	const cells: string[] = []
	let cell = ""
	let pipes = 0
	let index = 0

	while (index < line.length) {
		const char = line.charAt(index)

		if (char === "\\" && line.charAt(index + 1) === "|") {
			cell += "|"
			index += 2
			continue
		}

		if (char === "`") {
			const end = codeSpanEnd(line, index)
			cell += line.slice(index, end).replaceAll("\\|", "|")
			index = end
			continue
		}

		if (char === "|") {
			cells.push(cell.trim())
			cell = ""
			pipes++
			index++
			continue
		}

		cell += char
		index++
	}

	cells.push(cell.trim())

	if (pipes === 0) {
		return null
	}

	// the pipes at either end of a row open and close it, so they leave an
	// empty cell outside the table.
	const trimmed = line.trim()

	if (trimmed.startsWith("|")) {
		cells.shift()
	}

	if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
		cells.pop()
	}

	return cells.length > 0 ? cells : null
}

// codeSpanEnd returns the index just past the code span that starts at
// index, or just past its opening backticks when nothing closes them. Only
// a run of exactly as many backticks closes a span.
function codeSpanEnd(line: string, index: number): number {
	let run = 0
	while (line.charAt(index + run) === "`") {
		run++
	}

	const fence = "`".repeat(run)
	let close = line.indexOf(fence, index + run)

	while (close !== -1 && line.charAt(close + run) === "`") {
		let next = close + run
		while (line.charAt(next) === "`") {
			next++
		}

		close = line.indexOf(fence, next)
	}

	return close === -1 ? index + run : close + run
}

// fitRow pads a body row with empty cells, or cuts it, to the given width.
function fitRow(cells: string[], width: number): string[] {
	if (cells.length >= width) {
		return cells.slice(0, width)
	}

	return [...cells, ...Array<string>(width - cells.length).fill("")]
}

// delimiterAlignment reads the alignment a delimiter cell such as ":---:"
// sets for its column.
function delimiterAlignment(cell: string): TableAlignment {
	const left = cell.startsWith(":")
	const right = cell.endsWith(":")

	if (left && right) {
		return "center"
	}

	if (right) {
		return "right"
	}

	return left ? "left" : null
}
