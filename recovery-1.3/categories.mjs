// Keep the storage order unchanged. The display order is independent of validation.
export function useTaskCategories(React, store) {
  const h = React.createElement
  const [filter, setFilter] = React.useState("all")
  const [draft, setDraft] = React.useState("core")
  const byId = Object.fromEntries(store.settings.categories.map(c => [c.id, c]))
  const options = ["core", "urgent", "habit", "misc"].map(id => byId[id])

  function choose(id) {
    setFilter(id)
    if (id !== "all") setDraft(id)
  }

  function select(value, onChange, label = "任务分类") {
    return h("select", {
      "aria-label": label, value, onChange: event => onChange(event.target.value),
      style: { borderLeft: "3px solid " + byId[value].color, paddingLeft: 5 }
    }, options.map(c => h("option", { key: c.id, value: c.id }, c.name)))
  }

  const bar = h("nav", { className: "filters task-filters", "aria-label": "筛选待办" },
    [{ id: "all", name: "全部" }, ...options].map(c =>
      h("button", {
        type: "button", key: c.id, title: c.name, onClick: () => choose(c.id),
        "aria-pressed": filter === c.id
      }, c.color && h("i", { style: { background: c.color } }), h("span", { className: "truncate" }, c.name))
    )
  )

  return {
    bar, draft, select,
    visible: store.todos.filter(item => filter === "all" || item.cat === filter),
    entry: select(draft, id => {
      setDraft(id)
      if (filter !== "all") setFilter(id)
    }, "新增任务分类"),
    color: item => byId[item.cat].color,
    label: item => h("span", { className: "task-category" }, byId[item.cat].name),
    afterEdit(id) {
      if (filter !== "all" && filter !== id) choose(id)
    }
  }
}
