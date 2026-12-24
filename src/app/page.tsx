import SmoothScroll from "@/components/SmoothScroll";
import Nav from "@/components/Nav";
import Clock from "@/components/Clock";
import Draw from "@/components/Draw";
import Menu from "@/components/Menu";
import Shop from "@/components/Shop";
import Locations from "@/components/Locations";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <>
      <SmoothScroll />
      <Nav />
      <main>
        <Clock />
        <Draw />
        <Menu />
        <Shop />
        <Locations />
      </main>
      <Footer />
    </>
  );
}
