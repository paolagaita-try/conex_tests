package com.trycore.preventa.contexto

import org.bonitasoft.engine.api.APIClient
import org.bonitasoft.engine.bpm.flownode.ActivityInstanceCriterion
import org.bonitasoft.engine.bpm.flownode.HumanTaskInstance
import org.bonitasoft.engine.business.data.SimpleBusinessDataReference

/**
 * Las tareas humanas pendientes de la persona (asignadas a ella o que puede tomar), con ese nombre y en estado
 * «ready»; de cada caso, el `ticketId` del objeto de negocio (`<variable>_ref` del contexto del caso, leído por su DAO
 * del motor, como en la extensión de consultas). El tipo del BDM se carga por nombre con el cargador del runtime.
 */
class MotorTareasBonita implements MotorTareas {

    private static final int MAXIMO = 500

    private final APIClient api
    private final String variable

    MotorTareasBonita(APIClient api, String variable) {
        this.api = api
        this.variable = variable
    }

    @Override
    Set<String> ticketsConTareaPendiente(long usuario, String nombreTarea) {
        List<HumanTaskInstance> tareas = []
        tareas.addAll(api.processAPI.getAssignedHumanTaskInstances(usuario, 0, MAXIMO, ActivityInstanceCriterion.DEFAULT))
        tareas.addAll(api.processAPI.getPendingHumanTaskInstances(usuario, 0, MAXIMO, ActivityInstanceCriterion.DEFAULT))
        tareas.findAll { it.name == nombreTarea && it.state == "ready" }
                .collect { ticketDelCaso(it.rootContainerId) }
                .findAll { it }
                .toSet()
    }

    private String ticketDelCaso(long caso) {
        def ref = api.processAPI.getProcessInstanceExecutionContext(caso)[variable + "_ref"]
        if (!(ref instanceof SimpleBusinessDataReference) || ref.storageId == null) return null
        ClassLoader cl = Thread.currentThread().contextClassLoader ?: MotorTareasBonita.classLoader
        Class dao = Class.forName(ref.type + "DAO", true, cl)
        def bean = api.getDAO(dao).findByPersistenceId(ref.storageId)
        bean?.ticketId as String
    }
}
