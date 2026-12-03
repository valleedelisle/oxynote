<script lang="ts" setup>
import type { VirtualElement } from "@floating-ui/dom"
import type { EditorState } from "@tiptap/pm/state"
import type { Editor } from "@tiptap/vue-3"
import { BubbleMenu } from "@tiptap/vue-3/menus"
import {
	cellPosition,
	setColumnAlign,
	tableCursor,
	type TableAlignment,
	type TableCursor,
} from "."

const props = defineProps<{
	editor: Editor
	container: HTMLElement | null
}>()

const COLUMN_HANDLE_KEY = "tableColumnHandle"
const ROW_HANDLE_KEY = "tableRowHandle"

const ALIGNMENTS = [
	{
		value: "left",
		icon: "mingcute:align-left-line",
		label: "editor.table.align-left",
	},
	{
		value: "center",
		icon: "mingcute:align-center-line",
		label: "editor.table.align-center",
	},
	{
		value: "right",
		icon: "mingcute:align-right-line",
		label: "editor.table.align-right",
	},
] as const

const { t } = useI18n()
const { isReadOnlyOrDiff } = useEditorMeta()

// the cell the handles stand for, read with the editor state the menus
// last decided to show from
const cursor = shallowRef<TableCursor | null>(null)

// a table wider than the page scrolls inside its block, which moves the
// cells out from under the handles. A scroll event does not bubble, so the
// document hears it while capturing.
useEventListener(document, "scroll", repositionHandles, {
	capture: true,
	passive: true,
})

// the handles follow the selection, so a document that turns read-only
// while the cursor sits in a table hides them at once
watch(isReadOnlyOrDiff, (readOnly) => {
	if (readOnly) {
		props.editor.view.dispatch(
			props.editor.state.tr
				.setMeta(COLUMN_HANDLE_KEY, "hide")
				.setMeta(ROW_HANDLE_KEY, "hide"),
		)
	}
})

// shouldShow shows the handles while the cursor sits in a table of an
// editable document
function shouldShow({ state }: { state: EditorState }): boolean {
	cursor.value = tableCursor(state)

	return cursor.value !== null && !isReadOnlyOrDiff.value
}

// cellAnchor is the cell at row and column of the cursor's table, for a
// handle to sit on
function cellAnchor(row: number, column: number): VirtualElement | null {
	const table = cursor.value
	const pos = table
		? cellPosition(props.editor.state, table.tablePos, row, column)
		: null
	const element = pos === null ? null : props.editor.view.nodeDOM(pos)

	return element instanceof HTMLElement ? element : null
}

// the column handle sits on the header cell of the cursor's column
function columnAnchor(): VirtualElement | null {
	return cellAnchor(0, cursor.value?.column ?? 0)
}

// the row handle sits on the first cell of the cursor's row
function rowAnchor(): VirtualElement | null {
	return cellAnchor(cursor.value?.row ?? 0, 0)
}

// repositionHandles moves the handles back onto their cells when a table
// the cursor sits in scrolls sideways
function repositionHandles(event: Event) {
	if (
		!cursor.value ||
		!(event.target instanceof HTMLElement) ||
		!event.target.classList.contains("tableWrapper")
	) {
		return
	}

	props.editor.view.dispatch(
		props.editor.state.tr
			.setMeta(COLUMN_HANDLE_KEY, "updatePosition")
			.setMeta(ROW_HANDLE_KEY, "updatePosition"),
	)
}

function insertColumn(side: "left" | "right") {
	const chain = props.editor.chain().focus()

	if (side === "left") {
		chain.addColumnBefore().run()
	} else {
		chain.addColumnAfter().run()
	}
}

function insertRow(side: "above" | "below") {
	const chain = props.editor.chain().focus()

	if (side === "above") {
		chain.addRowBefore().run()
	} else {
		chain.addRowAfter().run()
	}
}

function alignColumn(align: TableAlignment) {
	props.editor.commands.focus()
	setColumnAlign(props.editor, align)
}
</script>

<template>
	<BubbleMenu
		:plugin-key="COLUMN_HANDLE_KEY"
		:editor="props.editor"
		:should-show="shouldShow"
		:get-referenced-virtual-element="columnAnchor"
		:update-delay="0"
		:options="{
			strategy: 'absolute',
			placement: 'top',
			offset: { mainAxis: -6 },
			shift: { boundary: props.container || undefined, padding: 8 },
		}"
		class="z-5"
	>
		<ShadcnUiDropdownMenu>
			<ShadcnUiDropdownMenuTrigger as-child>
				<button
					type="button"
					data-testid="table-column-handle"
					:aria-label="t('editor.table.column-menu')"
					class="flex h-3 w-7 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-accent data-[state=open]:bg-accent"
				>
					<Icon name="mingcute:more-1-line" class="size-3" />
				</button>
			</ShadcnUiDropdownMenuTrigger>
			<ShadcnUiDropdownMenuContent side="bottom" align="start" loop>
				<ShadcnUiDropdownMenuItem @click="insertColumn('left')">
					<Icon name="mingcute:arrow-left-line" />
					{{ t("editor.table.insert-column-left") }}
				</ShadcnUiDropdownMenuItem>
				<ShadcnUiDropdownMenuItem @click="insertColumn('right')">
					<Icon name="mingcute:arrow-right-line" />
					{{ t("editor.table.insert-column-right") }}
				</ShadcnUiDropdownMenuItem>
				<ShadcnUiDropdownMenuSeparator />
				<ShadcnUiDropdownMenuItem
					v-for="alignment in ALIGNMENTS"
					:key="alignment.value"
					@click="alignColumn(alignment.value)"
				>
					<Icon :name="alignment.icon" />
					{{ t(alignment.label) }}
					<Icon
						v-if="cursor?.align === alignment.value"
						name="mingcute:check-line"
						class="ml-auto"
					/>
				</ShadcnUiDropdownMenuItem>
				<template v-if="(cursor?.columns ?? 0) > 1">
					<ShadcnUiDropdownMenuSeparator />
					<ShadcnUiDropdownMenuItem
						variant="destructive"
						@click="props.editor.chain().focus().deleteColumn().run()"
					>
						<Icon name="mingcute:delete-2-line" />
						{{ t("editor.table.delete-column") }}
					</ShadcnUiDropdownMenuItem>
				</template>
			</ShadcnUiDropdownMenuContent>
		</ShadcnUiDropdownMenu>
	</BubbleMenu>
	<BubbleMenu
		:plugin-key="ROW_HANDLE_KEY"
		:editor="props.editor"
		:should-show="shouldShow"
		:get-referenced-virtual-element="rowAnchor"
		:update-delay="0"
		:options="{
			strategy: 'absolute',
			placement: 'left',
			offset: { mainAxis: -6 },
			shift: { boundary: props.container || undefined, padding: 8 },
		}"
		class="z-5"
	>
		<ShadcnUiDropdownMenu>
			<ShadcnUiDropdownMenuTrigger as-child>
				<button
					type="button"
					data-testid="table-row-handle"
					:aria-label="t('editor.table.row-menu')"
					class="flex h-7 w-3 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-accent data-[state=open]:bg-accent"
				>
					<Icon name="mingcute:more-2-line" class="size-3" />
				</button>
			</ShadcnUiDropdownMenuTrigger>
			<ShadcnUiDropdownMenuContent side="right" align="start" loop>
				<ShadcnUiDropdownMenuItem
					v-if="(cursor?.row ?? 0) > 0"
					@click="insertRow('above')"
				>
					<Icon name="mingcute:arrow-up-line" />
					{{ t("editor.table.insert-row-above") }}
				</ShadcnUiDropdownMenuItem>
				<ShadcnUiDropdownMenuItem @click="insertRow('below')">
					<Icon name="mingcute:arrow-down-line" />
					{{ t("editor.table.insert-row-below") }}
				</ShadcnUiDropdownMenuItem>
				<template v-if="(cursor?.row ?? 0) > 0">
					<ShadcnUiDropdownMenuSeparator />
					<ShadcnUiDropdownMenuItem
						variant="destructive"
						@click="props.editor.chain().focus().deleteRow().run()"
					>
						<Icon name="mingcute:delete-2-line" />
						{{ t("editor.table.delete-row") }}
					</ShadcnUiDropdownMenuItem>
				</template>
			</ShadcnUiDropdownMenuContent>
		</ShadcnUiDropdownMenu>
	</BubbleMenu>
</template>
