package com.portfolio.Pet.Clinic.API.Services;

import com.portfolio.Pet.Clinic.API.DTOS.OwnerRequestDTO;
import com.portfolio.Pet.Clinic.API.DTOS.OwnerResponseDTO;
import com.portfolio.Pet.Clinic.API.DTOS.OwnerUpdateDTO;
import com.portfolio.Pet.Clinic.API.Entities.Owner;
import com.portfolio.Pet.Clinic.API.Entities.User;
import com.portfolio.Pet.Clinic.API.Exceptions.DuplicateResourceException;
import com.portfolio.Pet.Clinic.API.Exceptions.ResourceNotFoundException;
import com.portfolio.Pet.Clinic.API.Repositories.OwnerRepository;
import com.portfolio.Pet.Clinic.API.Repositories.UserRepository;
import com.portfolio.Pet.Clinic.API.security.SecurityUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class OwnerService {
    private final OwnerRepository ownerRepository;
    private final UserRepository userRepository;

    public OwnerService(OwnerRepository ownerRepository, UserRepository userRepository) {
        this.ownerRepository = ownerRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public OwnerResponseDTO create(OwnerRequestDTO inputData) {
        if (ownerRepository.existsByEmail(inputData.email())) {
            throw new DuplicateResourceException("E-mail já cadastrado: " + inputData.email());
        }

        Owner owner = new Owner(inputData);
        String username = SecurityUtils.getCurrentUsername();
        if (username != null) {
            User currentUser = userRepository.findByUsername(username).orElse(null);
            owner.setUser(currentUser);
        }

        Owner ownerSalva = ownerRepository.save(owner);
        return new OwnerResponseDTO(ownerSalva);
    }

    @Transactional(readOnly = true)
    public List<OwnerResponseDTO> listAll() {
        List<Owner> ownerList;
        if (SecurityUtils.isAdmin()) {
            ownerList = ownerRepository.findAll();
        } else {
            String username = SecurityUtils.getCurrentUsername();
            ownerList = username != null
                    ? ownerRepository.findAllByUserUsername(username)
                    : List.of();
        }
        return ownerList.stream()
                .map(OwnerResponseDTO::new)
                .toList();
    }

    @Transactional(readOnly = true)
    public OwnerResponseDTO findById(Long id) {
        Owner owner = ownerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Owner não encontrado"));
        assertOwnerAccess(owner);
        return new OwnerResponseDTO(owner);
    }

    @Transactional
    public OwnerResponseDTO update(Long id, OwnerUpdateDTO updadeData) {
        Owner owner = ownerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Owner não encontrado"));
        assertOwnerAccess(owner);

        if (ownerRepository.existsByEmailAndIdNot(updadeData.email(), id)) {
            throw new DuplicateResourceException("E-mail já cadastrado: " + updadeData.email());
        }

        owner.setName(updadeData.name());
        owner.setEmail(updadeData.email());
        owner.setPhone(updadeData.phone());

        Owner ownerUpdate = ownerRepository.save(owner);
        return new OwnerResponseDTO(ownerUpdate);
    }

    @Transactional
    public void delete(Long id) {
        Owner owner = ownerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Owner não encontrado"));
        ownerRepository.delete(owner);
    }

    private void assertOwnerAccess(Owner owner) {
        if (SecurityUtils.isAdmin()) {
            return;
        }
        String currentUsername = SecurityUtils.getCurrentUsername();
        if (owner.getUser() == null || !owner.getUser().getUsername().equals(currentUsername)) {
            throw new AccessDeniedException("Acesso negado a este tutor.");
        }
    }
}
