package com.portfolio.Pet.Clinic.API.Repositories;


import com.portfolio.Pet.Clinic.API.Entities.Owner;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface OwnerRepository extends JpaRepository<Owner, Long> {

    boolean existsByEmail(String email);

    boolean existsByEmailAndIdNot(String email, Long id);

    List<Owner> findAllByUserUsername(String username);

}
