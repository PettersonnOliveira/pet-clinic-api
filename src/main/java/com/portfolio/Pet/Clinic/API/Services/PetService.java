package com.portfolio.Pet.Clinic.API.Services;

import com.portfolio.Pet.Clinic.API.DTOS.PetRequestDTO;
import com.portfolio.Pet.Clinic.API.DTOS.PetResponseDTO;
import com.portfolio.Pet.Clinic.API.DTOS.PetUpdateDTO;
import com.portfolio.Pet.Clinic.API.Entities.Owner;
import com.portfolio.Pet.Clinic.API.Entities.Pet;
import com.portfolio.Pet.Clinic.API.Exceptions.ResourceNotFoundException;
import com.portfolio.Pet.Clinic.API.Repositories.OwnerRepository;
import com.portfolio.Pet.Clinic.API.Repositories.PetRepository;
import com.portfolio.Pet.Clinic.API.security.SecurityUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class PetService {
    private final PetRepository petRepository;
    private final OwnerRepository ownerRepository;

    public PetService(PetRepository petRepository, OwnerRepository ownerRepository) {
        this.petRepository = petRepository;
        this.ownerRepository = ownerRepository;
    }

    @Transactional
    public PetResponseDTO create(PetRequestDTO inputData) {
        Owner owner = ownerRepository.findById(inputData.ownerId())
                .orElseThrow(() -> new ResourceNotFoundException("Owner não encontrado"));
        assertOwnerAccess(owner);

        Pet pet = new Pet(inputData);
        pet.setOwner(owner);
        Pet petSalva = petRepository.save(pet);
        return new PetResponseDTO(petSalva);
    }

    @Transactional(readOnly = true)
    public List<PetResponseDTO> listAll() {
        List<Pet> petList;
        if (SecurityUtils.isAdmin()) {
            petList = petRepository.findAll();
        } else {
            String username = SecurityUtils.getCurrentUsername();
            petList = username != null
                    ? petRepository.findAllByOwnerUserUsername(username)
                    : List.of();
        }
        return petList.stream()
                .map(PetResponseDTO::new)
                .toList();
    }

    @Transactional(readOnly = true)
    public PetResponseDTO findById(Long id) {
        Pet pet = petRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pet não encontrado"));
        assertOwnerAccess(pet.getOwner());
        return new PetResponseDTO(pet);
    }

    @Transactional
    public PetResponseDTO update(Long id, PetUpdateDTO updateData) {
        Pet pet = petRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pet não encontrado"));
        assertOwnerAccess(pet.getOwner());

        pet.setName(updateData.name());
        pet.setSpecies(updateData.species());
        pet.setBreed(updateData.breed());
        pet.setAge(updateData.age());

        Pet petUpdate = petRepository.save(pet);
        return new PetResponseDTO(petUpdate);
    }

    @Transactional
    public void delete(Long id) {
        Pet pet = petRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pet não encontrado"));
        petRepository.delete(pet);
    }

    private void assertOwnerAccess(Owner owner) {
        if (SecurityUtils.isAdmin()) {
            return;
        }
        String currentUsername = SecurityUtils.getCurrentUsername();
        if (owner == null || owner.getUser() == null
                || !owner.getUser().getUsername().equals(currentUsername)) {
            throw new AccessDeniedException("Acesso negado a este animal.");
        }
    }
}
