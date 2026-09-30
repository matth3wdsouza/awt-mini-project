// Manager screen: the day summary, the two manager-only jobs — closing bills
// (mark-as-paid, OrdersPanel) and managing the menu (MenuPanel). Each panel
// owns its own data fetching so loading and error states live with the fetch
// that produced them (§11.3); ManagerStats is no different, and it is
// deliberately non-blocking — a failed report must not stop a manager from
// closing bills.
import OrdersPanel from "./OrdersPanel";
import MenuPanel from "./MenuPanel";
import ManagerStats from "./ManagerStats";
import PageHeader from "./PageHeader";

export default function ManagerView() {
  return (
    <section>
      <PageHeader
        eyebrow="Manager"
        title="Manager"
        subtitle="Close out served bills and keep the menu accurate. Every action here is authorised on the server, not just hidden in this UI."
      />

      <ManagerStats />

      <div className="manager-panels">
        <OrdersPanel />
        <MenuPanel />
      </div>
    </section>
  );
}
