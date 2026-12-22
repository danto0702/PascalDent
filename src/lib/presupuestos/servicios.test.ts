import { describe, expect, it } from "vitest";
import { filtrarServicios, leerServiciosDeFilas, plantillaServicios, serviciosAFilas, validarServicio } from "./servicios";

describe("validarServicio", () => {
  it("acepta un servicio válido y normaliza", () => {
    const r = validarServicio({ nombre: "  Resina   1 superficie ", cups_codigo: "pru001", categoria: "Operatoria", precio: "80.000", duracion_min: "30" });
    expect(r).toEqual({ ok: true, datos: { nombre: "Resina 1 superficie", cups_codigo: "PRU001", categoria: "Operatoria", precio_base: 80000, duracion_min: 30, activo: true } });
  });
  it("rechaza nombre corto, CUPS mal formado, precio con decimales y duración fuera de rango", () => {
    expect(validarServicio({ nombre: "A", precio: 1 }).ok).toBe(false);
    expect(validarServicio({ nombre: "Limpieza", cups_codigo: "12", precio: 1 }).ok).toBe(false);
    expect(validarServicio({ nombre: "Limpieza", precio: "80000,5" }).ok).toBe(false);
    expect(validarServicio({ nombre: "Limpieza", precio: "" }).ok).toBe(false);
    expect(validarServicio({ nombre: "Limpieza", precio: 10, duracion_min: "2" }).ok).toBe(false);
  });
  it("el CUPS y la duración son opcionales", () => {
    const r = validarServicio({ nombre: "Limpieza", precio: 0 });
    expect(r.ok && r.datos.cups_codigo === null && r.datos.duracion_min === null).toBe(true);
  });
});

describe("leerServiciosDeFilas", () => {
  const enc = ["Servicio", "Código CUPS", "Categoría", "Precio (COP)", "Duración (min)", "Activo"];
  it("lee filas válidas e informa las malas con su número de fila", () => {
    const r = leerServiciosDeFilas([enc, ["Limpieza", "", "Prevención", "50000", "30", "Sí"], ["", "", "", "", "", ""], ["Mal precio", "", "", "abc", "", ""], ["Inactivo", "", "", "10.000", "", "No"], ["limpieza", "", "", "1", "", ""]]);
    expect(r.fatal).toBeUndefined();
    expect(r.validas.map((v) => [v.fila, v.nombre, v.precio_base, v.activo])).toEqual([[2, "Limpieza", 50000, true], [5, "Inactivo", 10000, false]]);
    expect(r.errores.map((e) => e.fila)).toEqual([4, 6]);
  });
  it("reconoce encabezados con otros nombres y sin tildes", () => {
    const r = leerServiciosDeFilas([["nombre", "valor"], ["Control", "20000"]]);
    expect(r.validas).toHaveLength(1);
  });
  it("sin columnas obligatorias o vacío da un error claro", () => {
    expect(leerServiciosDeFilas([["Otra", "Cosa"], ["a", "b"]]).fatal).toMatch(/columnas/);
    expect(leerServiciosDeFilas([]).fatal).toBeDefined();
    expect(leerServiciosDeFilas([enc]).fatal).toMatch(/no tiene servicios/);
  });
  it("Sí/No inválido se informa", () => {
    expect(leerServiciosDeFilas([enc, ["A1", "", "", "1", "", "tal vez"]]).errores).toHaveLength(1);
  });
  it("exportar e importar son simétricos", () => {
    const filas = serviciosAFilas([{ id: "1", nombre: "Limpieza", cups_codigo: "PRU001", categoria: "Prevención", precio_base: 50000, duracion_min: 30, activo: false }]);
    const r = leerServiciosDeFilas(filas.map((f) => f.map(String)));
    expect(r.validas[0]).toMatchObject({ nombre: "Limpieza", cups_codigo: "PRU001", categoria: "Prevención", precio_base: 50000, duracion_min: 30, activo: false });
  });
  it("el archivo de ejemplo no trae precios inventados", () => {
    expect(plantillaServicios()).toHaveLength(1);
  });
});

describe("filtrarServicios", () => {
  const lista = [
    { nombre: "Resina de una superficie", categoria: "Operatoria", cups_codigo: "PRU001" },
    { nombre: "Extracción simple", categoria: "Cirugía", cups_codigo: null },
  ];
  it("busca sin tildes, mayúsculas ni orden de palabras", () => {
    expect(filtrarServicios(lista, "EXTRACCION").map((s) => s.nombre)).toEqual(["Extracción simple"]);
    expect(filtrarServicios(lista, "superficie resina")).toHaveLength(1);
    expect(filtrarServicios(lista, "pru001")).toHaveLength(1);
    expect(filtrarServicios(lista, "cirugia simple")).toHaveLength(1);
    expect(filtrarServicios(lista, "")).toHaveLength(2);
  });
});
