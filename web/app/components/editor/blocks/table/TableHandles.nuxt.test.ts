import { mountSuspended } from "@nuxt/test-utils/runtime"
import Document from "@tiptap/extension-document"
import Paragraph from "@tiptap/extension-paragraph"
import Text from "@tiptap/extension-text"
import { Editor } from "@tiptap/vue-3"
import { BubbleMenu } from "@tiptap/vue-3/menus"
import { enableAutoUnmount, type VueWrapper } from "@vue/test-utils"
import { afterEach, beforeEach, describe, it, vi } from "vitest"
import TableHandles from "./TableHandles.vue"
import { TableBlock, TableCellBlock, TableHeaderBlock, TableRowBlock } from "."
import {
	cell,
	cellAttrs,
	cellTextPos,
	paragraph,
	row,
	shape,
	table,
} from "./test-helpers"
import { clearTeleportedOverlays, menuItem, t } from "~/components/test-helpers"

let editor: Editor | null = null

// the handles render into the editor's own dom, so each test takes its
// handles and editor down again
describe("<TableHandles>", { concurrent: false }, () => {
	enableAutoUnmount(afterEach)

	beforeEach(() => {
		clearTeleportedOverlays()
	})

	afterEach(() => {
		useEditorMeta().setEditable(true)
		useEditorStore().setReviewableDiffActive(false)

		if (editor) {
			const element = editor.view.dom.parentElement

			editor.destroy()
			element?.remove()
			editor = null
		}
	})

	it("shows both handles while the cursor sits in a table", async ({
		expect,
	}) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)

		expect(menus(wrapper).map((menu) => shouldShow(menu, target))).toEqual([
			true,
			true,
		])
	})

	it("hides the handles outside a table", async ({ expect }) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(target.state.doc.content.size - 1)
		const wrapper = await mountHandles(target)

		expect(shouldShow(at0(wrapper), target)).toBe(false)
	})

	it("hides the handles while the document is read-only", async ({
		expect,
	}) => {
		useEditorMeta().setEditable(false)
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)

		expect(shouldShow(at0(wrapper), target)).toBe(false)
	})

	it("hides the shown handles once the document turns read-only", async ({
		expect,
	}) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)
		const dispatch = vi.spyOn(target.view, "dispatch")

		useEditorMeta().setEditable(false)
		await nextTick()

		expect(dispatch).toHaveBeenCalledTimes(1)
		expect(dispatch.mock.calls[0]?.[0].getMeta("tableColumnHandle")).toBe(
			"hide",
		)
		expect(dispatch.mock.calls[0]?.[0].getMeta("tableRowHandle")).toBe("hide")
	})

	it("hides the handles while a draft's diff is shown", async ({ expect }) => {
		useEditorStore().setReviewableDiffActive(true)
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)

		expect(shouldShow(at0(wrapper), target)).toBe(false)
	})

	it("sits the column handle on the header cell and the row handle on the first cell", async ({
		expect,
	}) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)
		const [column, rowMenu] = menus(wrapper)
		if (!column || !rowMenu) {
			throw new Error("the handles did not render")
		}
		shouldShow(column, target)

		expect(anchorText(column)).toBe("Port")
		expect(anchorText(rowMenu)).toBe("node")
	})

	it("offers the column actions with the column's alignment checked", async ({
		expect,
	}) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)

		await openHandle("table-column-handle")

		expect(openMenuItems()).toEqual([
			t("editor.table.insert-column-left"),
			t("editor.table.insert-column-right"),
			t("editor.table.align-left"),
			t("editor.table.align-center"),
			t("editor.table.align-right"),
			t("editor.table.delete-column"),
		])
		expect(checkedItems()).toEqual([t("editor.table.align-right")])
		expect(
			menuItem(t("editor.table.delete-column")).getAttribute("data-variant"),
		).toBe("destructive")
	})

	it.for([
		{
			name: "inserts a column to the left",
			input: "editor.table.insert-column-left",
			expected: [
				["th:", "th:Exporter", "th:Port"],
				["td:", "td:node", "td:9100"],
			],
		},
		{
			name: "inserts a column to the right",
			input: "editor.table.insert-column-right",
			expected: [
				["th:Exporter", "th:", "th:Port"],
				["td:node", "td:", "td:9100"],
			],
		},
		{
			name: "deletes the column",
			input: "editor.table.delete-column",
			expected: [["th:Port"], ["td:9100"]],
		},
	])("$name", async ({ input, expected }, { expect }) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 0))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)
		await openHandle("table-column-handle")

		menuItem(t(input)).click()

		expect(shape(target.state.doc.firstChild)).toEqual(expected)
	})

	it("aligns every cell of the column", async ({ expect }) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 0))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)
		await openHandle("table-column-handle")

		menuItem(t("editor.table.align-center")).click()

		expect(cellAttrs(target.state.doc.firstChild, "align")).toEqual([
			"center",
			"right",
			"center",
			"right",
		])
	})

	it("offers no column deletion in a table of one column", async ({
		expect,
	}) => {
		const target = makeTableEditor([
			table([row("tableHeader", ["a"]), row("tableCell", ["1"])]),
			paragraph("after"),
		])
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 0))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)

		await openHandle("table-column-handle")

		expect(openMenuItems()).not.toContain(t("editor.table.delete-column"))
	})

	it("offers only a row below on the header row", async ({ expect }) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 0, 1))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)

		await openHandle("table-row-handle")

		expect(openMenuItems()).toEqual([t("editor.table.insert-row-below")])
	})

	it.for([
		{
			name: "inserts a row above",
			input: "editor.table.insert-row-above",
			expected: [
				["th:Exporter", "th:Port"],
				["td:", "td:"],
				["td:node", "td:9100"],
			],
		},
		{
			name: "inserts a row below",
			input: "editor.table.insert-row-below",
			expected: [
				["th:Exporter", "th:Port"],
				["td:node", "td:9100"],
				["td:", "td:"],
			],
		},
		{
			name: "deletes the row",
			input: "editor.table.delete-row",
			expected: [["th:Exporter", "th:Port"]],
		},
	])("$name from a body row", async ({ input, expected }, { expect }) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 0))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)
		await openHandle("table-row-handle")

		menuItem(t(input)).click()

		expect(shape(target.state.doc.firstChild)).toEqual(expected)
	})

	it("moves the handles along when the table scrolls sideways", async ({
		expect,
	}) => {
		const target = makeTableEditor()
		target.commands.setTextSelection(cellTextPos(target.state.doc, 0, 1, 1))
		const wrapper = await mountHandles(target)
		shouldShow(at0(wrapper), target)
		const dispatch = vi.spyOn(target.view, "dispatch")

		target.view.dom
			.querySelector(".tableWrapper")
			?.dispatchEvent(new Event("scroll"))
		target.view.dom.querySelector("td")?.dispatchEvent(new Event("scroll"))

		expect(dispatch).toHaveBeenCalledTimes(1)
		expect(dispatch.mock.calls[0]?.[0].getMeta("tableColumnHandle")).toBe(
			"updatePosition",
		)
		expect(dispatch.mock.calls[0]?.[0].getMeta("tableRowHandle")).toBe(
			"updatePosition",
		)
	})
})

function makeTableEditor(
	content = [
		table([
			{
				type: "tableRow",
				content: [
					cell("tableHeader", "Exporter"),
					cell("tableHeader", "Port", { align: "right" }),
				],
			},
			{
				type: "tableRow",
				content: [
					cell("tableCell", "node"),
					cell("tableCell", "9100", { align: "right" }),
				],
			},
		]),
		paragraph("after"),
	],
): Editor {
	const element = document.createElement("div")
	document.body.appendChild(element)

	editor = new Editor({
		element,
		extensions: [
			Document,
			Paragraph,
			Text,
			TableBlock,
			TableRowBlock,
			TableHeaderBlock,
			TableCellBlock,
		],
		content: { type: "doc", content },
	})

	return editor
}

function mountHandles(target: Editor): Promise<VueWrapper> {
	return mountSuspended(TableHandles, {
		props: { editor: target, container: null },
	})
}

function menus(wrapper: VueWrapper) {
	return wrapper.findAllComponents(BubbleMenu)
}

type MenuWrapper = ReturnType<typeof menus>[number]

function at0(wrapper: VueWrapper): MenuWrapper {
	const first = menus(wrapper)[0]
	if (!first) {
		throw new Error("no handle rendered")
	}

	return first
}

// asks a handle's bubble menu whether it would show for the current state,
// which also records the cell the menus act on
function shouldShow(menu: MenuWrapper, target: Editor): boolean {
	const check = menu.props("shouldShow") as (
		opts: Record<string, unknown>,
	) => boolean

	return check({ editor: target, state: target.state })
}

// the text of the cell a handle's bubble menu sits on
function anchorText(menu: MenuWrapper): string {
	const element = menu.props("getReferencedVirtualElement")?.()

	return element instanceof HTMLElement ? element.textContent.trim() : ""
}

// a dropdown opens on a click, and its body is teleported into <body>
async function openHandle(testId: string) {
	const handle = document.body.querySelector<HTMLElement>(
		`[data-testid="${testId}"]`,
	)
	if (!handle) {
		throw new Error(`no handle ${testId}`)
	}

	handle.click()
	await nextTick()
	await nextTick()
}

function openMenuItems(): string[] {
	return Array.from(
		document.body.querySelectorAll("[role='menu'] [role^='menuitem']"),
	).map((el) => el.textContent.trim())
}

// the menu rows that carry the check mark. The icon module renders each
// icon as a span classed after its name.
function checkedItems(): string[] {
	return Array.from(
		document.body.querySelectorAll("[role='menu'] [role^='menuitem']"),
	)
		.filter((el) => el.querySelector(".iconify.i-mingcute\\:check-line"))
		.map((el) => el.textContent.trim())
}
