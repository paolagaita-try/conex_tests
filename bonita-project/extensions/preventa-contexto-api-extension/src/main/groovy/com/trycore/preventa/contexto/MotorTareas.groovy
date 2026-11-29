package com.trycore.preventa.contexto

/**
 * Lo que `preventa/enValidacion` pregunta al motor de Bonita: los tickets de los casos en los que la persona tiene
 * pendiente (asignada o por tomar) la tarea con ese nombre. Lo implementa `MotorTareasBonita` sobre `ProcessAPI`;
 * los tests usan un doble.
 */
interface MotorTareas {
    Set<String> ticketsConTareaPendiente(long usuario, String nombreTarea)
}
