import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./auth/ProtectedRoute";
import { BOARD_ROLES } from "./auth/roles";
import { useAuth } from "./auth/AuthContext";
import Navbar from "./components/Navbar";
import WaiterView from "./components/WaiterView";
import KitchenView from "./components/KitchenView";
import ManagerView from "./components/ManagerView";
import Login from "./components/Login";
import Register from "./components/Register";

export default function App() {
  const { user } = useAuth();

  return (
    <div className="app">
      <Navbar />
      <main className="app-main">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                {user?.role === "kitchen" ? (
                  <Navigate to="/kitchen" replace />
                ) : (
                  <WaiterView />
                )}
              </ProtectedRoute>
            }
          />

          <Route
            path="/kitchen"
            element={
              <ProtectedRoute role={BOARD_ROLES}>
                <KitchenView />
              </ProtectedRoute>
            }
          />

          <Route
            path="/manager"
            element={
              <ProtectedRoute role="manager">
                <ManagerView />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
