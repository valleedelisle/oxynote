import Paragraph from "@tiptap/extension-paragraph"
import {
	TableCell as BaseTableCell,
	TableHeader as BaseTableHeader,
} from "@tiptap/extension-table"

// a cell holds one paragraph, as a Markdown table cell holds one line of
// inline text
export const TableHeader = BaseTableHeader.extend({ content: Paragraph.name })
export const TableCell = BaseTableCell.extend({ content: Paragraph.name })
