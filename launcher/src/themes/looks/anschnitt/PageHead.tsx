/** Riesige Überschrift der Hauptseiten – derselbe Schriftzug wie der Profilname auf der Startseite. */
export function PageHead({ title }: { title: string }) {
  return (
    <header className="schnitt-head">
      <h1>{title}</h1>
    </header>
  );
}
