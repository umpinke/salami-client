package dev.salamiclient.cosmetics.outfits;

/** Ein gespeichertes Outfit. {@code id} bleibt beim Umbenennen und Überschreiben gleich. */
public record Outfit(String id, String name, Look look) {}
