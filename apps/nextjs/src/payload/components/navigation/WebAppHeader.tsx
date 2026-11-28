/**
 * Above the Navigation table (collection `beforeListTable`), on the family's
 * Web App tab: how the table works. The table is the web app's /a sidebar
 * menu; the native app's menu is the other tab (AppNavigationView).
 */
export function WebAppHeader() {
  return (
    <header className="kit-nav-section">
      <p className="kit-nav-section__hint">
        The sidebar menu in the web app (<code>/a</code>). Drag rows to reorder;
        open a row to rename it, change its icon, limit who sees it or turn it
        off. To group items under a collapsible heading, choose{" "}
        <strong>Create New</strong> to add a group, then set{" "}
        <strong>Group</strong> on each item that belongs in it.
      </p>
    </header>
  );
}
