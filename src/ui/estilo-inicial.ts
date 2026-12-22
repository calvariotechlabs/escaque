// Aplica el estilo guardado antes de la primera pintura, para que la página no parpadee en otro color.
// Es un script clásico (sin import ni export): así bloquea la pintura en todos los navegadores. La lista
// de estilos válidos la comprueba después `main.ts`; un nombre desconocido se ve como Azul mientras tanto.
{
  try {
    const saved = localStorage.getItem("escaque:estilo");
    if (saved !== null && /^[a-z]+$/.test(saved)) document.documentElement.setAttribute("data-estilo", saved);
  } catch {
    // Almacenamiento bloqueado: manda el modo claro u oscuro del dispositivo.
  }
}
