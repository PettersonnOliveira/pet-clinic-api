package com.portfolio.Pet.Clinic.API.DTOS;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PetRequestDTO(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotBlank(message = "Espécie é obrigatória")
        @Size(max = 60, message = "Espécie deve ter no máximo 60 caracteres")
        String species,

        @Size(max = 80, message = "Raça deve ter no máximo 80 caracteres")
        String breed,

        @NotNull(message = "Idade é obrigatória")
        @Min(value = 0, message = "Idade não pode ser negativa")
        Integer age,

        @NotNull(message = "Id do proprietário é obrigatório")
        Long ownerId

){
}
