// Manager screen: two panels handle the manager-only jobs — closing bills
// (mark-as-paid, OrdersPanel) and managing the menu (MenuPanel). Each panel
// owns its own data fetching so loading and error states live with the
// fetch that produced them (§11.3).
import OrdersPanel from "./OrdersPanel";
import MenuPanel from "./MenuPanel";

export default function ManagerView() {
  return (
    <section>
      <h2>Manager</h2>
      <div className="manager-panels">
        <OrdersPanel />
        <MenuPanel />
      </div>
    </section>
  );
}