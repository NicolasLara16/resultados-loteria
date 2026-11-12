/** Home (C0): página em branco, sem nenhum dado de loteria (real ou fictício). */
export default function HomePage() {
  return (
    <main>
      <h1>Portal de Loterias</h1>
      <p>Em construção.</p>
      {/* D21: links para o conferidor são <a href> simples (documento novo). */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: cruza root layout, recarga completa obrigatória */}
      <a href="/conferir">Conferir apostas</a>
    </main>
  );
}
