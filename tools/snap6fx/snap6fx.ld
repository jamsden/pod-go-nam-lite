ENTRY(c_select)
SECTIONS { . = BASE; .all : { *(.text*) *(.rodata*) . = ALIGN(4); *(.data*) *(.state) *(.bss*) . = ALIGN(16); } /DISCARD/ : { *(.ARM.*) *(.comment) *(.note*) } }
