-- 006: corrige ISIN (la carga inicial guardo texto basura) y lo deja nulo donde no se conoce
update public.activos set isin = null;
update public.activos set isin = 'FR0000121014' where nombre = 'AC LVMH';
update public.activos set isin = 'FR0000447823' where nombre = 'Axa Tresor Court Terme C';
update public.activos set isin = 'IE00BYX5NX33' where nombre = 'Fidelity MSCI World Index Fund P-ACC-EUR';
update public.activos set isin = 'FR0000989626' where nombre = 'Groupama Tresorerie IC';
update public.activos set isin = 'IE00B4L5Y983' where nombre = 'iShares Core MSCI World';
update public.activos set isin = 'IE000ZYRH0Q7' where nombre = 'iShares Developed World Index (IE) Acc EUR clase S';
update public.activos set isin = 'IE00B4ND3602' where nombre = 'Physical Gold (PPFB)';
update public.activos set isin = 'IE00B43VDT70' where nombre = 'Physical Silver (8PSB)';
update public.activos set isin = 'IE00B246KL88' where nombre = 'Vanguard 20+y euro treasury fund';
