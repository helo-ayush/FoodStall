import "./styles/base.css";
import "./styles/shop.css";
import "./styles/pages.css";
import "./styles/admin.css";
import Stall from "./Stall";

export const metadata = {
  title: "Daily Routine · Pure veg stall",
  description:
    "Order from the stall, pick your extras, get a token and collect it fresh. Eat here or take it packed.",
};
export const viewport = { themeColor: "#f8f0de" };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <Stall>{children}</Stall>
      </body>
    </html>
  );
}
